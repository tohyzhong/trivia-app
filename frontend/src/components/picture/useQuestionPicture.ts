import { useRef, useState } from "react";
import {
  jpegOf,
  uploadPicture,
  uploadProblemOf,
  UNREADABLE_PICTURE
} from "../../utils/picture";

// The most the server keeps of a question picture.
const WIDEST = 800;
const TALLEST = 1600;

/** The whole picture, at most `WIDEST` across and `TALLEST` down. */
const shrunk = (photo: ImageBitmap) => {
  const scale = Math.min(1, WIDEST / photo.width, TALLEST / photo.height);
  return jpegOf(
    photo,
    { left: 0, top: 0, width: photo.width, height: photo.height },
    {
      width: Math.round(photo.width * scale),
      height: Math.round(photo.height * scale)
    }
  );
};

/** The picture chosen for a knowledge question, and its upload. */
export const useQuestionPicture = () => {
  const [chosen, setChosen] = useState<{ photo: ImageBitmap; name: string }>();
  const [problem, setProblem] = useState<string | null>(null);
  // Sending a question again must not spend another of the hour's uploads.
  const stored = useRef<{ photo: ImageBitmap; path: string }>(null);

  const choose = async (file: File) => {
    setProblem(null);
    try {
      setChosen({ photo: await createImageBitmap(file), name: file.name });
    } catch {
      setChosen(undefined);
      setProblem(UNREADABLE_PICTURE);
    }
  };

  /** The chosen picture's path on the server, or null when the upload was refused. */
  const upload = async (photo: ImageBitmap) => {
    if (stored.current?.photo === photo) return stored.current.path;
    setProblem(null);
    try {
      const path = await uploadPicture("question", await shrunk(photo));
      stored.current = { photo, path };
      return path;
    } catch (error) {
      setProblem(uploadProblemOf(error));
      return null;
    }
  };

  const clear = () => setChosen(undefined);

  return { chosen, problem, choose, upload, clear };
};
