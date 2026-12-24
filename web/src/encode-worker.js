// Runs encodePictures() away from the page, which stays quick meanwhile. An
// import map does not reach a worker, so the page says where the library is.
import { encodePictures } from './encode.js';

onmessage = async ({ data: { id, library, job } }) => {
  try {
    postMessage({ id, made: await encodePictures(await import(library), job) });
  } catch (e) {
    postMessage({ id, error: e.message });
  }
};
