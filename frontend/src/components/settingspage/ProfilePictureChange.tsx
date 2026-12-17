import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { useBusy } from "../../hooks/useBusy";
import { setError } from "../../redux/errorSlice";
import {
  jpegOf,
  uploadPicture,
  uploadProblemOf,
  UNREADABLE_PICTURE,
  type Area
} from "../../utils/picture";
import { pictureProps } from "../../utils/pictureSrc";
import PickPictureButton from "../picture/PickPictureButton";
import PictureError from "../picture/PictureError";
import PhotoDialog from "./PhotoDialog";
import "../../styles/picture.css";

const SIDE = 256;

interface ProfilePictureChangeProps {
  username: string;
  picture: string;
  onChanged: (picture: string) => void;
}

const ProfilePictureChange: React.FC<ProfilePictureChangeProps> = ({
  username,
  picture,
  onChanged
}) => {
  const dispatch = useDispatch();
  const { busy, run } = useBusy();
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const choose = async (file: File) => {
    setProblem(null);
    try {
      setPhoto(await createImageBitmap(file));
    } catch {
      setProblem(UNREADABLE_PICTURE);
    }
  };

  const save = (chosen: ImageBitmap, square: Area) =>
    run(async () => {
      setProblem(null);
      try {
        const size = { width: SIDE, height: SIDE };
        const jpeg = await jpegOf(chosen, square, size);
        onChanged(await uploadPicture("profile", jpeg));
        setPhoto(null);
        dispatch(
          setError({
            errorMessage: "Profile picture updated successfully!",
            success: true
          })
        );
      } catch (error) {
        // The dialog stays, so the chosen square is not lost and Save tries again.
        setProblem(uploadProblemOf(error));
      }
    });

  return (
    <section className="picture-card">
      <h2>Profile picture</h2>
      <div className="picture-card-who">
        <img {...pictureProps(picture)} alt={username} />
        <div>
          <strong>{username}</strong>
          <PickPictureButton label="Choose a photo" onPick={choose} />
        </div>
      </div>
      <p>
        Pick a photo from this device. You can zoom and move it before you save.
      </p>
      {!photo && <PictureError message={problem} />}
      {photo && (
        <PhotoDialog
          photo={photo}
          busy={busy}
          problem={problem}
          onSave={(square) => save(photo, square)}
          // An upload under way cannot be taken back, so the dialog stays until it answers.
          onCancel={() => {
            if (busy) return;
            setPhoto(null);
            setProblem(null);
          }}
        />
      )}
    </section>
  );
};

export default ProfilePictureChange;
