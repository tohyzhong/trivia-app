import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_ZOOM, squareOf, viewOf, type Area } from "../../utils/picture";
import ActionButton from "../ActionButton";
import PictureCanvas from "../picture/PictureCanvas";
import PictureError from "../picture/PictureError";

const ZOOM_STEP = 0.25;
// One arrow press moves the photo this part of the frame.
const MOVE_PART = 0.1;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
};
const ZOOM_KEYS: Record<string, number> = { "+": 1, "=": 1, "-": -1 };

/** The chosen square, and the ways to change it: drag, arrow keys, slider, plus and minus. */
const useCrop = (photo: ImageBitmap) => {
  const [view, setView] = useState(() =>
    viewOf(photo, { zoom: 1, x: photo.width / 2, y: photo.height / 2 })
  );
  const square = squareOf(photo, view);
  const held = useRef<{ x: number; y: number } | null>(null);

  const zoomTo = (zoom: (from: number) => number) =>
    setView((now) => viewOf(photo, { ...now, zoom: zoom(now.zoom) }));
  // The photo moves under a fixed frame, so the square moves the opposite way.
  const movePhoto = (right: number, down: number) =>
    setView((now) =>
      viewOf(photo, { ...now, x: now.x - right, y: now.y - down })
    );

  return {
    view,
    square,
    zoomTo,
    zoomKeys: (event: React.KeyboardEvent) => {
      const way = ZOOM_KEYS[event.key];
      if (way) zoomTo((from) => from + way * ZOOM_STEP);
    },
    frame: {
      onKeyDown: (event: React.KeyboardEvent) => {
        const arrow = ARROWS[event.key];
        if (!arrow) return;
        event.preventDefault();
        const step = square.width * MOVE_PART;
        movePhoto(arrow[0] * step, arrow[1] * step);
      },
      onPointerDown: (event: React.PointerEvent) => {
        held.current = { x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      },
      onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
        const from = held.current;
        const ring = event.currentTarget.firstElementChild!;
        const shown = ring.getBoundingClientRect().width;
        if (!from || !shown) return;
        const scale = square.width / shown;
        held.current = { x: event.clientX, y: event.clientY };
        movePhoto(
          (event.clientX - from.x) * scale,
          (event.clientY - from.y) * scale
        );
      },
      onPointerUp: () => (held.current = null),
      onPointerCancel: () => (held.current = null)
    }
  };
};

/** Where the whole photo sits so that the chosen square fills the round frame. */
const placed = (photo: ImageBitmap, square: Area) => ({
  width: `${(photo.width / square.width) * 100}%`,
  left: `${(-square.left / square.width) * 100}%`,
  top: `${(-square.top / square.height) * 100}%`
});

interface PhotoDialogProps {
  photo: ImageBitmap;
  busy: boolean;
  /** Why the last Save was refused. */
  problem: string | null;
  onSave: (square: Area) => void;
  onCancel: () => void;
}

/** Lets the player choose which round part of a photo becomes their picture. */
const PhotoDialog: React.FC<PhotoDialogProps> = ({
  photo,
  busy,
  problem,
  onSave,
  onCancel
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const crop = useCrop(photo);

  // Modal, so the browser keeps focus inside; closed before removal, so it hands focus back.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  // Beside the page, not in the card: it lies over the page and is no part of its layout.
  return createPortal(
    <dialog
      ref={dialog}
      className="photo-dialog"
      aria-labelledby="photo-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onKeyDown={crop.zoomKeys}
    >
      <h2 id="photo-dialog-title">Adjust your photo</h2>
      <div
        className="photo-crop"
        role="application"
        aria-label="Photo position"
        aria-describedby="photo-hint"
        tabIndex={0}
        {...crop.frame}
      >
        <div className="photo-ring">
          <PictureCanvas
            picture={photo}
            label="Photo being adjusted"
            style={placed(photo, crop.square)}
          />
        </div>
      </div>
      <p id="photo-hint">Drag the photo to move it.</p>
      <label className="photo-zoom">
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={ZOOM_STEP}
          value={crop.view.zoom}
          onChange={(event) => crop.zoomTo(() => Number(event.target.value))}
        />
      </label>
      <PictureError message={problem} />
      <div className="photo-buttons">
        <ActionButton variant="plain" onClick={onCancel}>
          Cancel
        </ActionButton>
        <ActionButton
          variant="success"
          busy={busy}
          onClick={() => onSave(crop.square)}
        >
          Save
        </ActionButton>
      </div>
    </dialog>,
    document.body
  );
};

export default PhotoDialog;
