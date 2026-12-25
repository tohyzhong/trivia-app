import { api, ApiError } from "./api";

/** The files the server takes. */
export const PICTURE_TYPES = "image/jpeg,image/png,image/webp,image/gif";

export const UNREADABLE_PICTURE =
  "That file is too big or is not a picture. Choose a different photo.";

// The server's own line for this names no limit.
const TOO_BIG = "That picture is over the 4 MB limit. Choose a different one.";

// The server's own line for this names no kind of limit.
const TOO_MANY = "Picture uploads are limited per hour. Try again later.";

// The server answers 503 while it works on other pictures, for a few seconds.
const BUSY =
  "The server is busy with other pictures. Wait a few seconds, then try again.";

const UPLOAD_FAILED = "The picture could not be uploaded. Try again.";

interface Size {
  width: number;
  height: number;
}

/** A part of a picture, in the picture's own pixels. */
export interface Area extends Size {
  left: number;
  top: number;
}

/** Which square of a picture is chosen: how far it is zoomed in, and its centre in picture pixels. */
export interface View {
  zoom: number;
  x: number;
  y: number;
}

export const MAX_ZOOM = 3;

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);

/** The nearest view to the one asked for whose square stays inside the picture. */
export const viewOf = ({ width, height }: Size, { zoom, x, y }: View): View => {
  const held = clamp(zoom, 1, MAX_ZOOM);
  const half = Math.min(width, height) / held / 2;
  return {
    zoom: held,
    x: clamp(x, half, width - half),
    y: clamp(y, half, height - half)
  };
};

/** The square a view shows. */
export const squareOf = ({ width, height }: Size, { zoom, x, y }: View) => {
  const side = Math.min(width, height) / zoom;
  return { left: x - side / 2, top: y - side / 2, width: side, height: side };
};

/** `area` of the picture as a JPEG of the given size. */
export const jpegOf = (picture: ImageBitmap, area: Area, size: Size) =>
  new Promise<Blob>((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d")!;
    // JPEG has no transparency: without this, clear parts turn black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(
      picture,
      area.left,
      area.top,
      area.width,
      area.height,
      0,
      0,
      size.width,
      size.height
    );
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(UPLOAD_FAILED))),
      "image/jpeg",
      0.9
    );
  });

/** Stores a picture and gives back the path it is served at. */
export const uploadPicture = async (kind: "profile" | "question", body: Blob) =>
  (
    await api<{ picture: string }>(`/api/pictures/${kind}`, {
      method: "POST",
      body,
      fallback: UPLOAD_FAILED
    })
  ).picture;

const LINES: Record<number, string> = {
  413: TOO_BIG,
  429: TOO_MANY,
  503: BUSY
};

/** The line to show for a failed upload: the server's own where it tells the player what to do. */
export const uploadProblemOf = (error: unknown) => {
  if (!(error instanceof ApiError)) return UPLOAD_FAILED;
  return (
    LINES[error.status] ?? (error.status >= 500 ? UPLOAD_FAILED : error.message)
  );
};
