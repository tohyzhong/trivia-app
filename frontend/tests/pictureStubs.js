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

// Every refusal of an upload: the status, the server's own line, and the line a player reads.
export const UPLOAD_REFUSALS = [
  [403, "Verify your email address first.", "Verify your email address first."],
  [404, "Profile not found.", "Profile not found."],
  [
    413,
    "Request body too large.",
    "That picture is over the 4 MB limit. Choose a different one."
  ],
  [
    415,
    "Upload a JPEG, PNG, WebP or GIF picture of at most 16 million pixels.",
    "Upload a JPEG, PNG, WebP or GIF picture of at most 16 million pixels."
  ],
  [
    429,
    "Too many requests. Please try again later.",
    "Picture uploads are limited per hour. Try again later."
  ],
  [500, "Server error", "The picture could not be uploaded. Try again."],
  [
    503,
    "The server is busy with other pictures. Please try again.",
    "The server is busy with other pictures. Wait a few seconds, then try again."
  ]
];
