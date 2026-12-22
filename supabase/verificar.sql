-- Pruebas del catálogo con los mismos permisos que el navegador. No se conservan los cambios.
begin;
set local role anon;
do $test$
declare
  datos jsonb;
  ficha jsonb := '{"id":"prueba-sofocles","nombre":"Clásicos","autor":"Sófocles","isbn":"8439540124","biblioteca":"principal","estante":"principal-f1-c1","idioma":"Español"}';
begin
  if has_table_privilege('anon','biblioteca.libros','delete') or has_table_privilege('anon','biblioteca.estantes','update') then
    raise exception 'Permisos de edición excesivos';
  end if;
  datos := public.biblioteca_sincronizar();
  if jsonb_array_length(datos->'libros')<>(select count(*) from biblioteca.libros)
     or public.biblioteca_sincronizar(datos->>'version')->'libros' <> 'null'::jsonb then
    raise exception 'Lectura del inventario';
  end if;
  datos := public.biblioteca_sincronizar('',jsonb_build_array(ficha || jsonb_build_object('nota',repeat('á',200))));
  if not (datos->'libros' @> jsonb_build_array(jsonb_build_object('id',ficha->>'id','nota',repeat('á',200)))) then
    raise exception 'La nota de 200 caracteres no se recuperó';
  end if;
  if not exists(select 1 from biblioteca.libros where id=ficha->>'id' and estado_lectura='leido' and valoracion=0 and isbn='8439540124') then
    raise exception 'Alta de ISBN-10';
  end if;
  ficha := ficha || '{"base":0,"biblioteca":"roble","estante":"roble-2","estadoLectura":"leyendo","pagina":57,"valoracion":4}'::jsonb;
  datos := public.biblioteca_sincronizar('',jsonb_build_array(ficha));
  if not exists(select 1 from biblioteca.libros where id=ficha->>'id' and estante='roble-2' and pagina=57 and valoracion=4 and nota=repeat('á',200) and revision=1 and version_anterior->>'estante'='principal-f1-c1') then
    raise exception 'Edición, página, estrellas y movimiento';
  end if;
  datos := public.biblioteca_sincronizar('',jsonb_build_array(ficha));
  if datos->'conflictos' <> '["prueba-sofocles"]'::jsonb then raise exception 'Control de concurrencia'; end if;
  datos := public.biblioteca_sincronizar('',jsonb_build_array(ficha || '{"isbn":"8439540125","base":1}'::jsonb));
  if datos->'invalidos' <> '["prueba-sofocles"]'::jsonb then raise exception 'Validación de ISBN'; end if;
  datos := public.biblioteca_sincronizar('',jsonb_build_array(ficha || jsonb_build_object('base',1,'nota',repeat('a',201))));
  if datos->'invalidos' <> '["prueba-sofocles"]'::jsonb then raise exception 'Límite de nota'; end if;
  datos := public.biblioteca_sincronizar('',jsonb_build_array(ficha || '{"base":1,"nota":"Releer el prólogo"}'::jsonb));
  if not exists(select 1 from biblioteca.libros where id=ficha->>'id' and nota='Releer el prólogo' and revision=2) then
    raise exception 'Editar nota';
  end if;
  datos := public.biblioteca_sincronizar('',jsonb_build_array(ficha || '{"base":2,"nota":null}'::jsonb));
  if not exists(select 1 from biblioteca.libros where id=ficha->>'id' and nota is null and revision=3) then
    raise exception 'Quitar nota';
  end if;
  if not biblioteca.isbn_valido('080442957X') or not biblioteca.isbn_valido('9780306406157') then raise exception 'Validez de X e ISBN-13'; end if;
end $test$;
rollback;
select (select count(*) from biblioteca.perfil) as perfiles, (select count(*) from biblioteca.estantes) as ubicaciones,
  count(*) as total, count(*) filter(where biblioteca='principal') as principal,
  count(*) filter(where biblioteca='roble') as roble, count(*) filter(where biblioteca='flotante') as flotante,
  count(*) filter(where estado_lectura='leido' and valoracion=0) as leidos_sin_valorar
from biblioteca.libros;
