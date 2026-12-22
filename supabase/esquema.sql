-- Instalación para un proyecto nuevo de Supabase. Ya aplicada a Mi biblioteca.
-- Dejar "biblioteca" fuera de los esquemas expuestos por la API de datos.
begin;
-- Perfil único compartido, sin cuentas de Auth. La app accede solo por la función de sincronización.
create schema biblioteca;
revoke all on schema biblioteca from public, anon, authenticated;
grant usage on schema biblioteca to anon;

create table biblioteca.perfil (
  id smallint primary key default 1 check (id=1),
  nombre text not null default 'Mi biblioteca'
);
create table biblioteca.muebles (
  id text primary key,
  nombre text not null
);
create table biblioteca.estantes (
  biblioteca text not null references biblioteca.muebles(id),
  id text not null,
  etiqueta text not null,
  primary key (biblioteca,id)
);

create function biblioteca.isbn_valido(codigo text)
returns boolean language plpgsql immutable strict parallel safe set search_path = '' as $$
declare suma integer := 0;
begin
  if codigo ~ '^[0-9]{9}[0-9X]$' and codigo <> '0000000000' then
    for i in 1..9 loop
      suma := suma + substr(codigo, i, 1)::integer * (11-i);
    end loop;
    suma := suma + case when right(codigo,1)='X' then 10 else right(codigo,1)::integer end;
    return suma % 11 = 0;
  elsif codigo ~ '^(978[0-9]|979[1-9])[0-9]{9}$' then
    for i in 1..13 loop
      suma := suma + substr(codigo,i,1)::integer * case when i % 2 = 0 then 3 else 1 end;
    end loop;
    return suma % 10 = 0;
  end if;
  return false;
end $$;
revoke all on function biblioteca.isbn_valido(text) from public, anon, authenticated;
grant execute on function biblioteca.isbn_valido(text) to anon;

create table biblioteca.libros (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,100}$'),
  perfil smallint not null default 1 references biblioteca.perfil(id) check(perfil=1),
  orden bigint generated always as identity unique,
  nombre varchar(200) not null check (length(btrim(nombre))>0),
  autor varchar(160) not null default '',
  genero varchar(100) not null default '',
  idioma varchar(60) not null default '',
  formato varchar(60) not null default '',
  isbn text check (isbn is null or biblioteca.isbn_valido(isbn)),
  biblioteca text not null,
  estante text not null,
  estado_lectura text not null default 'leido' check(estado_lectura in ('sinLeer','leyendo','leido')),
  pagina bigint check (pagina is null or (estado_lectura='leyendo' and pagina between 1 and 9007199254740991)),
  valoracion smallint not null default 0 check (valoracion between 0 and 5),
  nota varchar(200),
  revision bigint not null default 0 check (revision>=0),
  version_anterior jsonb,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (biblioteca,estante) references biblioteca.estantes(biblioteca,id)
);
create index biblioteca_libros_ubicacion on biblioteca.libros(biblioteca,estante,orden);
create index biblioteca_libros_perfil on biblioteca.libros(perfil);
create index biblioteca_libros_isbn on biblioteca.libros(isbn) where isbn is not null;

alter table biblioteca.perfil enable row level security;
alter table biblioteca.muebles enable row level security;
alter table biblioteca.estantes enable row level security;
alter table biblioteca.libros enable row level security;

revoke all on biblioteca.perfil,biblioteca.muebles,biblioteca.estantes,biblioteca.libros from public,anon,authenticated;
revoke all on sequence biblioteca.libros_orden_seq from public,anon,authenticated;
grant select(id) on biblioteca.perfil to anon;
grant select on biblioteca.muebles,biblioteca.estantes,biblioteca.libros to anon;
grant insert(id,nombre,autor,genero,idioma,formato,isbn,biblioteca,estante,estado_lectura,pagina,valoracion,nota)
 on biblioteca.libros to anon;
grant update(nombre,autor,genero,idioma,formato,isbn,biblioteca,estante,estado_lectura,pagina,valoracion,nota,revision,actualizado_en,version_anterior)
 on biblioteca.libros to anon;

-- La función pública restringe el lote y valida cada revisión. Sin borrados ni escrituras REST directas.
create policy perfil_unico on biblioteca.perfil for select to anon
 using(id=1);
create policy leer_muebles on biblioteca.muebles for select to anon
 using((select exists(select 1 from biblioteca.perfil where id=1)));
create policy leer_estantes on biblioteca.estantes for select to anon
 using((select exists(select 1 from biblioteca.perfil where id=1)));
create policy leer_libros on biblioteca.libros for select to anon
 using(perfil=(select id from biblioteca.perfil));
create policy crear_libro on biblioteca.libros for insert to anon
 with check(perfil=(select id from biblioteca.perfil));
create policy editar_libro on biblioteca.libros for update to anon
 using(perfil=(select id from biblioteca.perfil))
 with check(perfil=(select id from biblioteca.perfil));

create function public.biblioteca_sincronizar(p_version text default '', p_cambios jsonb default '[]'::jsonb)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare
  item jsonb;
  anterior bigint;
  version_actual text;
  datos jsonb;
  invalidos text[] := '{}'::text[];
  conflictos text[] := '{}'::text[];
begin
  if jsonb_typeof(p_cambios) is distinct from 'array' or jsonb_array_length(p_cambios)>100 then
    raise exception using errcode='22023', message='Lote no válido';
  end if;
  for item in select value from jsonb_array_elements(p_cambios) order by value->>'id' loop
    begin
      anterior := (item->>'base')::bigint;
      if anterior is null then
        insert into biblioteca.libros
          (id,nombre,autor,genero,idioma,formato,isbn,biblioteca,estante,estado_lectura,pagina,valoracion,nota)
        values (
          item->>'id', btrim(item->>'nombre'), coalesce(item->>'autor',''), coalesce(item->>'genero',''),
          coalesce(item->>'idioma',''), coalesce(item->>'formato',''), nullif(item->>'isbn',''),
          item->>'biblioteca', item->>'estante', coalesce(item->>'estadoLectura','leido'),
          (item->>'pagina')::bigint, coalesce((item->>'valoracion')::smallint,0), nullif(btrim(item->>'nota'),''))
        on conflict (id) do nothing;
      else
        update biblioteca.libros as b set
          version_anterior=to_jsonb(b) - 'version_anterior',
          nombre=btrim(item->>'nombre'), autor=coalesce(item->>'autor',''),
          genero=coalesce(item->>'genero',''), idioma=coalesce(item->>'idioma',''),
          formato=coalesce(item->>'formato',''), isbn=nullif(item->>'isbn',''),
          biblioteca=item->>'biblioteca', estante=item->>'estante',
          estado_lectura=item->>'estadoLectura', pagina=(item->>'pagina')::bigint,
          -- Una pestaña anterior que no envíe la nota debe conservarla.
          nota=case when item ? 'nota' then nullif(btrim(item->>'nota'),'') else b.nota end,
          valoracion=(item->>'valoracion')::smallint, revision=b.revision+1, actualizado_en=clock_timestamp()
        where b.id=item->>'id' and b.revision=anterior;
      end if;
      if not found then conflictos := array_append(conflictos,item->>'id'); end if;
    exception when data_exception or integrity_constraint_violation then
      invalidos := array_append(invalidos,item->>'id');
    end;
  end loop;
  -- La revisión cambia con cada alta o edición. Una consulta sin novedades no envía el catálogo.
  select (count(*)::text || '-' || coalesce(sum(revision),0)::text) into version_actual
    from biblioteca.libros;
  if version_actual is distinct from p_version or jsonb_array_length(p_cambios)>0 then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'nombre',nombre,'autor',autor,'genero',genero,'idioma',idioma,'formato',formato,
      'isbn',isbn,'biblioteca',biblioteca,'estante',estante,'estadoLectura',estado_lectura,
      'pagina',pagina,'valoracion',valoracion,'nota',nota,'order',orden,'revision',revision
    ) order by orden),'[]'::jsonb) into datos from biblioteca.libros;
  end if;
  return jsonb_build_object('version',version_actual,'libros',datos,'conflictos',conflictos,'invalidos',invalidos);
end $$;

revoke all on function public.biblioteca_sincronizar(text,jsonb) from public,anon,authenticated;
grant execute on function public.biblioteca_sincronizar(text,jsonb) to anon;
notify pgrst,'reload schema';

-- El disparador opcional de Supabase para activar RLS es exclusivamente administrativo.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
commit;
