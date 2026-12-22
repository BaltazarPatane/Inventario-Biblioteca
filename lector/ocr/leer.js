// Una foto por proceso. El navegador libera el motor y la imagen al terminar o cancelar.
importScripts('./tesseract-core-lstm.js');

self.onmessage = async ({ data: photo }) => {
  let api;
  try {
    const [engine, model, bytes] = await Promise.all([
      TesseractCore({TesseractProgress() {}}),
      fetch('./spa.traineddata').then(response => {
        if (!response.ok) throw new Error('model');
        return response.arrayBuffer();
      }),
      photo.arrayBuffer()
    ]);
    engine.FS.writeFile('spa.traineddata', new Uint8Array(model));
    engine.FS.writeFile('/input', new Uint8Array(bytes));
    api = new engine.TessBaseAPI();
    if (api.Init(null, 'spa', 1) !== 0) throw new Error('init');
    api.SetVariable('user_defined_dpi', '150');
    // Buscar líneas sueltas a distintas alturas y en tamaños distintos.
    api.SetVariable('tessedit_pageseg_mode', '11');
    if (api.SetImageFile(1, 0) !== 0) throw new Error('image');
    api.Recognize(null);
    self.postMessage({ tsv: api.GetTSVText() });
  } catch {
    self.postMessage({ error: true });
  } finally {
    api?.End();
  }
};
