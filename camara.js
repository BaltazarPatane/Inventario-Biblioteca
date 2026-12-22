// Los fotogramas y las fotos se decodifican localmente, sin subir imágenes.
(() => {
  const camera = document.querySelector('#isbn-camera');
  const editor = document.querySelector('#book-editor');
  const video = camera.querySelector('video');
  const status = camera.querySelector('.camera-status');
  const hint = camera.querySelector('.camera-hint');
  const guide = camera.querySelector('.camera-guide');
  const photo = camera.querySelector('#isbn-photo');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', {willReadFrequently:true});
  let session = 0, timer, picking = false;
  let decoder;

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

  function found(code) {
    dismissCamera();
    if (editor.open) window.inventory.scannedISBN(code);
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
    if (error.name === 'NotAllowedError') {
      report('El navegador no tiene permiso para usar la cámara.', 'Podés habilitarla, elegir una foto o escribir el ISBN.');
    } else if (error.message === 'reader') {
      decoder = null;
      report('No se pudo cargar el lector. Recargá la página o ingresá el ISBN a mano.');
    } else {
      report('No pudimos abrir la cámara.', 'Podés leer una foto o ingresar el ISBN a mano.');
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
              hint.textContent = 'Probá alejar un poco el libro y evitá los reflejos.';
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

  async function readPhoto(file) {
    restart.hidden = true;
    stopCamera();
    const id = session;
    report('Leyendo foto…');
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const detect = await (decoder ||= reader());
      if (!current(id)) return;
      const w = image.naturalWidth, h = image.naturalHeight;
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
      report('No encontramos un ISBN legible.', 'Probá una foto de cerca, con el código completo y derecho.');
    } catch (error) {
      if (!current(id)) return;
      if (error.message === 'reader') return unavailable(error);
      report('No pudimos leer la foto. Probá con otra o ingresá los dígitos.');
    } finally {
      URL.revokeObjectURL(url);
      if (current(id)) {
        canvas.width = canvas.height = 0;
        restart.hidden = false;
      }
    }
  }

  const restart = camera.querySelector('.camera-restart');
  editor.querySelector('.isbn-scan').addEventListener('click', () => {
    if (camera.open) return;
    camera.showModal();
    start();
  });
  restart.addEventListener('click', start);
  camera.querySelector('.camera-photo').addEventListener('click', () => {
    stopCamera();
    picking = true;
    report('Elegí una foto del código de barras.');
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
  camera.querySelector('.camera-manual').addEventListener('click', () => {
    dismissCamera();
    editor.querySelector('.isbn-manual').click();
  });
  camera.addEventListener('close', () => { if (!camera.open) stopCamera(); });
  editor.addEventListener('close', () => { if (camera.open) dismissCamera(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && camera.open && !picking) dismissCamera();
  });
  window.addEventListener('pagehide', dismissCamera);
})();
