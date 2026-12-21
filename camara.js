// Sólo se muestra el video local. No se capturan ni se procesan imágenes.
(() => {
  const camera = document.querySelector('#isbn-camera');
  const editor = document.querySelector('#book-editor');
  const video = camera.querySelector('video');
  const status = camera.querySelector('.camera-status');
  let session = 0;

  function stopCamera() {
    ++session;
    video.srcObject?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  }

  function dismissCamera() {
    stopCamera();
    camera.close();
  }

  async function preview() {
    if (camera.open) return;
    const request = ++session;
    status.textContent = 'Abriendo cámara…';
    status.hidden = false;
    camera.showModal();
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'Este navegador no permite acceder a la cámara.';
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }, audio: false
      });
      // El permiso puede llegar después de cerrar la ventana.
      if (request !== session || !camera.open || document.hidden) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      video.srcObject = stream;
      await video.play();
      if (request === session) status.hidden = true;
    } catch (error) {
      if (request !== session) return;
      stopCamera();
      status.textContent = error.name === 'NotAllowedError'
        ? 'No hay permiso para usar la cámara. Podés habilitarlo en el navegador.'
        : 'No se pudo abrir la cámara en este dispositivo.';
    }
  }

  editor.querySelector('.isbn-scan').addEventListener('click', preview);
  camera.querySelector('.camera-dismiss').addEventListener('click', dismissCamera);
  camera.querySelector('.camera-manual').addEventListener('click', () => {
    dismissCamera();
    editor.querySelector('.isbn-manual').click();
  });
  camera.addEventListener('close', () => { if (!camera.open) stopCamera(); });
  editor.addEventListener('close', () => { if (camera.open) dismissCamera(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && camera.open) dismissCamera();
  });
  window.addEventListener('pagehide', dismissCamera);
})();
