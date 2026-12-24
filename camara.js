// El vídeo y los códigos siempre se leen en el dispositivo. Solo el modo
// de portada con IA envía una imagen reducida tras la acción del usuario.
(() => {
  const camera = document.querySelector('#isbn-camera');
  const editor = document.querySelector('#book-editor');
  const video = camera.querySelector('video');
  const status = camera.querySelector('.camera-status');
  const hint = camera.querySelector('.camera-hint');
  const guide = camera.querySelector('.camera-guide');
  const photo = camera.querySelector('#isbn-photo');
  const choose = camera.querySelector('.camera-photo');
  const capture = camera.querySelector('.camera-capture');
  const manual = camera.querySelector('.camera-manual');
  const title = camera.querySelector('#camera-title');
  const description = camera.querySelector('#camera-description');
  const barcodeDescription = description.textContent;
  const vision = camera.querySelector('.vision-choice');
  const useAI = vision.querySelector('input');
  const explanation = vision.querySelector('p');
  try { useAI.checked = localStorage.getItem('biblioteca-vision') !== 'local'; } catch {}
  function explainVision() {
    explanation.textContent = useAI.checked
      ? 'Al sacar o elegir la foto, enviás una copia reducida a Cloudflare. La biblioteca no guarda la imagen.'
      : 'La foto queda en tu dispositivo. Se consulta el catálogo con el texto leído.';
  }
  useAI.addEventListener('change', () => {
    try { localStorage.setItem('biblioteca-vision', useAI.checked ? 'ia' : 'local'); } catch {}
    explainVision();
  });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', {willReadFrequently:true});
  let session = 0, timer, picking = false;
  let decoder;
  let cover = false, readingPhoto;

  // Con una señal apaisada, mostrar todo el ancho para no recortar los bordes del EAN.
  function fitVideo() {
    if (video.videoWidth && video.videoHeight) {
      camera.style.setProperty('--video-ratio', String(video.videoWidth / video.videoHeight));
    }
  }
  video.addEventListener('resize', fitVideo);

  async function reader() {
    // Safari y otros navegadores sin BarcodeDetector usan el lector incluido en la app.
    let native;
    try {
      if (window.BarcodeDetector && (await BarcodeDetector.getSupportedFormats()).includes('ean_13')) {
        native = new BarcodeDetector({formats:['ean_13']});
      }
    } catch {}
    const zxing = await import('./lector/zxing-ean13.js?v=1').catch(() => null);
    if (!native && !zxing) throw new Error('reader');
    const ean = zxing && new zxing.EAN13Reader();
    return async () => {
      if (native) {
        try {
          const codes = await native.detect(canvas);
          const match = codes.find(item => !isbnError(item.rawValue));
          if (match) return match.rawValue;
          if (!ean) return codes[0]?.rawValue;
        } catch { native = null; }
      }
      if (!ean) throw new Error('reader');
      const {width, height} = canvas;
      const pixels = context.getImageData(0, 0, width, height);
      const source = new zxing.RGBLuminanceSource(new Int32Array(pixels.data.buffer), width, height);
      const image = new zxing.BinaryBitmap(new zxing.GlobalHistogramBinarizer(source));
      try {
        return ean.decode(image).getText();
      } catch {
        // Es normal que el encuadre aún no tenga un código legible.
        return null;
      }
    };
  }

  function stopCamera() {
    ++session;
    clearTimeout(timer);
    readingPhoto?.abort();
    readingPhoto = null;
    capture.hidden = true;
    choose.disabled = false;
    useAI.disabled = false;
    video.srcObject?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    guide.hidden = true;
    canvas.width = canvas.height = 0;
  }

  function dismissCamera() {
    picking = false;
    stopCamera();
    camera.close();
  }

  function report(text, help = '') {
    status.textContent = text;
    status.hidden = !text;
    guide.hidden = !!text;
    hint.textContent = help;
  }

  function found(code, photo) {
    dismissCamera();
    if (editor.open) window.inventory.scannedISBN(code, photo);
  }

  function current(id) {
    return id === session && camera.open && editor.open;
  }

  function drawFrame() {
    // Reproducir el recorte visible de object-fit: cover antes de leer la franja central.
    const w = video.videoWidth, h = video.videoHeight;
    const visible = Math.min(w, h * video.clientWidth / video.clientHeight);
    const band = Math.min(h, visible * .55);
    const width = Math.min(1200, Math.round(visible));
    const height = Math.round(band * width / visible);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.drawImage(video, (w - visible) / 2, (h - band) / 2, visible, band, 0, 0, width, height);
  }

  function unavailable(error) {
    stopCamera();
    restart.hidden = false;
    const help = cover ? 'Podés elegir una foto de la portada.' : 'Podés elegir una foto o ingresar el ISBN a mano.';
    if (error.name === 'NotAllowedError') {
      report('El navegador no tiene permiso para usar la cámara.', help);
    } else if (error.message === 'reader') {
      decoder = null;
      report('No se pudo cargar el lector. Recargá la página o ingresá el ISBN a mano.');
    } else {
      report('No pudimos abrir la cámara.', help);
    }
  }

  async function start() {
    picking = false;
    restart.hidden = true;
    stopCamera();
    const id = session;
    report('Abriendo cámara…');
    if (!navigator.mediaDevices?.getUserMedia) {
      unavailable(new Error('camera'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1080} },
        audio: false
      });
      if (!current(id) || document.hidden) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      video.srcObject = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (current(id)) unavailable(new Error('ended'));
      });
      video.muted = true;
      await video.play();
      if (!current(id)) return;
      fitVideo();
      if (cover) {
        report('', 'Evitá los reflejos y mantené el libro derecho.');
        capture.hidden = false;
        return;
      }
      const detect = await (decoder ||= reader());
      if (!current(id)) return;
      report('', 'Buscando un ISBN…');
      const started = Date.now();
      let previous = '', lastRead = 0;
      async function scan() {
        if (!current(id)) return;
        try {
          if (video.readyState >= 2 && video.videoWidth && video.clientWidth) {
            drawFrame();
            const code = await detect();
            if (!current(id)) return;
            if (code && !isbnError(code)) {
              // Confirmar el mismo número en dos fotogramas antes de consultar la ficha.
              if (previous === code && Date.now() - lastRead < 1500) return found(code);
              previous = code;
              lastRead = Date.now();
            } else if (code) {
              hint.textContent = 'Buscá el código que empieza con 978 o 979.';
            } else if (!previous && Date.now() - started > 6000 && hint.textContent === 'Buscando un ISBN…') {
              hint.textContent = 'Alejá el libro si se cortan las barras. Si solo hay números, elegí una foto o ingresalos a mano.';
            }
          }
          timer = setTimeout(scan, 130);
        } catch (error) {
          if (current(id)) unavailable(error);
        }
      }
      scan();
    } catch (error) {
      if (current(id)) unavailable(error);
    }
  }

  async function visionBook(signal) {
    const small = document.createElement('canvas');
    const scale = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
    small.width = Math.round(canvas.width * scale);
    small.height = Math.round(canvas.height * scale);
    if (Math.min(small.width, small.height) < 64) return null;
    small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
    const jpeg = quality => new Promise(resolve => small.toBlob(resolve, 'image/jpeg', quality));
    let body = await jpeg(.83);
    if (body?.size > 480 * 1024) body = await jpeg(.65);
    if (!body || body.size > 480 * 1024 || signal.aborted) return null;
    const response = await consultaBiblioteca(new URL('api/portada', document.baseURI), {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: {'Content-Type': 'image/jpeg', 'X-Biblioteca': 'portada'}, body, signal
    });
    if (!response.ok) throw new Error(response.status === 429 ? 'quota' : 'vision');
    const {ficha} = await response.json();
    if (!ficha?.nombre) return null;
    return {...ficha, vision: true, titulos: [ficha.nombre], autores: ficha.autor ? [ficha.autor] : []};
  }

  async function recognize(id, isCover) {
    choose.disabled = true;
    useAI.disabled = true;
    const visionActive = isCover && useAI.checked;
    report(visionActive ? 'Identificando la portada con IA…' : isCover ? 'Leyendo portada…' : 'Buscando el número impreso…',
      visionActive ? 'Buscando título, autor y género.' : 'La foto se procesa en tu dispositivo.');
    readingPhoto = new AbortController();
    const {signal} = readingPhoto;
    let reason = '';
    try {
      if (visionActive) {
        const controller = new AbortController();
        const abort = () => controller.abort();
        signal.addEventListener('abort', abort, {once: true});
        const deadline = setTimeout(abort, 29200);
        const slow = setTimeout(() => {
          if (current(id)) hint.textContent = 'La IA está tardando. Si falla, vamos a leer el texto en tu dispositivo.';
        }, 7500);
        let book;
        try {
          book = await visionBook(controller.signal);
          if (!book) reason = 'La IA no identificó una portada.';
        } catch (error) {
          reason = error.message === 'quota' ? 'Se alcanzó el límite de IA.' : 'La IA no respondió.';
        } finally {
          clearTimeout(deadline);
          clearTimeout(slow);
          signal.removeEventListener('abort', abort);
        }
        if (!current(id)) return;
        if (book) {
          dismissCamera();
          window.inventory.readCover(book);
          return;
        }
        report('Probando el lector de texto…', reason + ' La foto se lee ahora en tu dispositivo.');
      }
      const tsv = await coverReader.read(canvas, signal);
      if (!current(id)) return;
      if (isCover) {
        const book = coverReader.parse(tsv, canvas.height);
        const code = coverReader.printedISBN(tsv);
        if (code) return found(code, book);
        if (!book) {
          report('No pudimos leer la portada.', (reason + ' Probá otra foto o escribí el nombre para buscarlo.').trim());
          return;
        }
        dismissCamera();
        window.inventory.readCover({...book, reason});
      } else {
        let code = coverReader.printedISBN(tsv);
        // Una línea de números muy grandes puede confundirse aun en una imagen nítida.
        if (code === '' && Math.max(canvas.width, canvas.height) > 800) {
          const small = document.createElement('canvas');
          small.width = Math.max(1, Math.round(canvas.width * .5));
          small.height = Math.max(1, Math.round(canvas.height * .5));
          small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
          const reduced = await coverReader.read(small, readingPhoto.signal);
          if (!current(id)) return;
          code = coverReader.printedISBN(reduced);
        }
        if (code) return found(code);
        report('No encontramos un único ISBN válido.', 'Probá con una foto más de cerca o ingresá el número a mano.');
      }
    } catch {
      if (current(id)) report('No pudimos leer el texto.', 'Revisá la conexión y probá otra vez.');
    } finally {
      if (current(id)) {
        stopCamera();
        restart.hidden = false;
      }
    }
  }

  function drawCover(source, w, h, crop) {
    const ratio = video.clientWidth / video.clientHeight;
    const width = crop ? Math.min(w, h * ratio) : w;
    const height = crop ? Math.min(h, w / ratio) : h;
    const scale = Math.min(1.6, (cover ? 1280 : 1400) / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, (w-width)/2, (h-height)/2, width, height, 0, 0, canvas.width, canvas.height);
  }

  capture.addEventListener('click', () => {
    if (!cover || !camera.open || !video.videoWidth || capture.hidden) return;
    drawCover(video, video.videoWidth, video.videoHeight, true);
    // Ya tenemos el fotograma. Soltar la cámara antes de iniciar el reconocimiento.
    const stream = video.srcObject;
    video.srcObject = null;
    stream?.getTracks().forEach(track => track.stop());
    capture.hidden = true;
    recognize(session, true);
  });

  async function readPhoto(file) {
    restart.hidden = true;
    stopCamera();
    const id = session;
    choose.disabled = true;
    report('Leyendo foto…');
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!current(id)) return;
      const w = image.naturalWidth, h = image.naturalHeight;
      if (cover) {
        drawCover(image, w, h, false);
        await recognize(id, true);
        return;
      }
      const detect = await (decoder ||= reader());
      if (!current(id)) return;
      const scale = Math.min(1, 2000 / Math.max(w, h));
      // Probar también el código de costado y las franjas superior e inferior de la foto.
      for (const rotate of [false, true]) {
        const width = Math.round((rotate ? h : w) * scale);
        const height = Math.round((rotate ? w : h) * scale);
        if (!width || !height) break;
        canvas.width = width;
        canvas.height = height;
        if (rotate) {
          context.translate(width, 0);
          context.rotate(Math.PI / 2);
        }
        context.drawImage(image, 0, 0, w * scale, h * scale);
        const code = await detect();
        if (!current(id)) return;
        if (code && !isbnError(code)) return found(code);
        const strip = Math.max(1, Math.floor(height / 4));
        const bottom = context.getImageData(0, height - strip, width, strip);
        const top = context.getImageData(0, 0, width, strip);
        canvas.height = strip;
        for (const area of [bottom, top]) {
          context.putImageData(area, 0, 0);
          const result = await detect();
          if (!current(id)) return;
          if (result && !isbnError(result)) return found(result);
        }
      }
      // Las ediciones viejas a veces solo traen el ISBN como texto.
      drawCover(image, w, h, false);
      await recognize(id, false);
    } catch (error) {
      if (!current(id)) return;
      if (error.message === 'reader') return unavailable(error);
      report('No pudimos abrir la foto. Probá con otra.');
    } finally {
      URL.revokeObjectURL(url);
      if (current(id)) {
        canvas.width = canvas.height = 0;
        choose.disabled = false;
        restart.hidden = false;
      }
    }
  }

  const restart = camera.querySelector('.camera-restart');
  function openCamera(isCover) {
    if (camera.open) return;
    cover = isCover;
    camera.classList.toggle('cover-mode', cover);
    title.textContent = cover ? 'Fotografiar portada' : 'Escanear código ISBN';
    description.textContent = cover ? 'Encuadrá la portada completa para que se lean el título y el autor.' : barcodeDescription;
    manual.hidden = cover;
    vision.hidden = !cover;
    explainVision();
    choose.querySelector('span').textContent = cover ? 'Elegir foto' : 'Leer una foto';
    camera.showModal();
    start();
  }
  editor.querySelector('.isbn-scan').addEventListener('click', () => openCamera(false));
  editor.querySelector('.cover-scan').addEventListener('click', () => openCamera(true));
  restart.addEventListener('click', start);
  choose.addEventListener('click', () => {
    stopCamera();
    picking = true;
    report(cover ? 'Elegí una foto de la portada.' : 'Elegí una foto del código de barras o del ISBN impreso.');
    restart.hidden = false;
    photo.value = '';
    photo.click();
  });
  photo.addEventListener('cancel', () => {
    picking = false;
    if (camera.open) start();
  });
  photo.addEventListener('change', () => {
    picking = false;
    const file = photo.files?.[0];
    photo.value = '';
    if (!camera.open) return;
    if (file) readPhoto(file);
    else start();
  });
  camera.querySelector('.camera-dismiss').addEventListener('click', dismissCamera);
  manual.addEventListener('click', () => {
    dismissCamera();
    if (editor.open) window.inventory.manualISBN();
  });
  camera.addEventListener('close', () => { if (!camera.open) stopCamera(); });
  editor.addEventListener('close', () => { if (!editor.open && camera.open) dismissCamera(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && camera.open && !picking) dismissCamera();
  });
  window.addEventListener('pagehide', dismissCamera);
})();
