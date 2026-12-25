import React, { useEffect, useRef } from "react";

// Some phones refuse a canvas much larger than this, and a preview needs no more.
const LONGEST_SIDE = 2048;

/** A chosen picture, painted as it will be saved (turned upright by the decoder). */
const PictureCanvas: React.FC<{
  picture: ImageBitmap;
  label: string;
  style?: React.CSSProperties;
}> = ({ picture, label, style }) => {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const target = canvas.current!;
    const scale = Math.min(
      1,
      LONGEST_SIDE / Math.max(picture.width, picture.height)
    );
    target.width = Math.round(picture.width * scale);
    target.height = Math.round(picture.height * scale);
    target
      .getContext("2d")
      ?.drawImage(picture, 0, 0, target.width, target.height);
  }, [picture]);

  return <canvas ref={canvas} role="img" aria-label={label} style={style} />;
};

export default PictureCanvas;
