import { encodeBody } from './jpeg.js';
import { buildPhoto } from './camera.js';

onmessage = ({ data: { id, camera, main, thumb, preview, date } }) => {
  try {
    const file = buildPhoto(camera, {
      main: encodeBody(main, 1_300_000), thumb: encodeBody(thumb, 7_000), preview: encodeBody(preview, 50_000), date,
    });
    postMessage({ id, file }, [file.buffer]);
  } catch (error) { postMessage({ id, error: error.message }); }
};
