import { vi } from "vitest";

// jsdom decodes no pictures and draws nothing: these stand in for the browser's picture APIs.
// `drawImage` records what would have been painted; a saved picture's bytes name its size.
export const stubPictureApis = ({ width = 1000, height = 500 } = {}) => {
  const bitmap = { width, height };
  const drawImage = vi.fn();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async (file) => {
      if (!file.type.startsWith("image/")) throw new Error("not a picture");
      return bitmap;
    })
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
    fillRect: vi.fn()
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    function toBlob(done, type) {
      done(new Blob([`${this.width}x${this.height}`], { type }));
    }
  );
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
  return { bitmap, drawImage };
};

export const jsonReply = (status, body = {}) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

export const pictureFile = (name = "me.png", type = "image/png") =>
  new File(["picture"], name, { type });

// jsdom's Blob has no text().
export const textOf = (blob) =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(blob);
  });
