import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { useImageProbe } from "../../hooks/useImageProbe";
import { useRequestAction } from "../../hooks/useRequestAction";
import ActionButton from "../ActionButton";

interface ProfilePictureChangeProps {
  username: string;
  onChanged: (profilePictureUrl: string) => void;
}

const ProfilePictureChange: React.FC<ProfilePictureChangeProps> = ({
  username,
  onChanged
}) => {
  const dispatch = useDispatch();
  const [newProfilePictureUrl, setNewProfilePictureUrl] = useState<string>("");
  const isValidImage = useImageProbe(newProfilePictureUrl);
  const { busy, send } = useRequestAction();
  const address = newProfilePictureUrl.trim();

  // Handle profile picture change
  const handleProfilePictureChange = async () => {
    if (!isValidImage) {
      // The picture is checked a moment after typing: until then it is not wrong, just unknown.
      const waiting = address !== "" && isValidImage === null;
      dispatch(
        setError({
          errorMessage: waiting
            ? "Wait for the image preview to load."
            : "Please enter a valid image URL",
          success: false
        })
      );
      return;
    }

    const saved = await send("/api/settings/update-profile-picture", {
      method: "POST",
      body: { username, profilePictureUrl: address },
      success: "Profile picture updated successfully!",
      fallback: "Error updating profile picture"
    });
    if (!saved) return;
    onChanged(address);
    setNewProfilePictureUrl("");
  };

  return (
    <form
      className="profile-picture-change"
      onSubmit={(e) => {
        e.preventDefault();
        handleProfilePictureChange();
      }}
    >
      <label htmlFor="profile-picture-url">
        {/* The colon is shown but kept out of the input's accessible name. */}
        New Profile Picture URL<span aria-hidden="true">:</span>
      </label>
      <small id="profile-picture-hint">
        An https image address on one of: i.imgur.com,
        avatars.githubusercontent.com, lh3.googleusercontent.com,
        upload.wikimedia.org, cdn.discordapp.com, media.discordapp.net,
        images.unsplash.com (up to 300 characters).
      </small>
      <input
        id="profile-picture-url"
        type="text"
        aria-describedby="profile-picture-hint"
        autoComplete="off"
        value={newProfilePictureUrl}
        onChange={(e) => setNewProfilePictureUrl(e.target.value)}
        placeholder="Enter new profile picture URL"
      />
      <ActionButton type="submit" busy={busy}>
        Update Profile Picture
      </ActionButton>
      {address && isValidImage ? (
        <div className="image-preview">
          <img
            src={address}
            alt="Preview"
            style={{ maxWidth: "300px", marginTop: "12px" }}
          />
        </div>
      ) : address && isValidImage === false ? (
        <p role="alert" style={{ color: "red" }}>
          ⚠️ Could not load image from provided URL.
        </p>
      ) : null}
    </form>
  );
};

export default ProfilePictureChange;
