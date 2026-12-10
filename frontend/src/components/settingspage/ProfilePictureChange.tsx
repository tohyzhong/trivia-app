import React, { useEffect, useId, useState } from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";

interface ProfilePictureChangeProps {
  username: string;
  onChanged: (profilePictureUrl: string) => void;
}

// Throws with the server's reason when the picture is refused.
async function saveProfilePicture(username: string, profilePictureUrl: string) {
  const response = await fetch(
    `${import.meta.env.VITE_API_URL}/api/settings/update-profile-picture`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      credentials: "include",
      body: JSON.stringify({ username, profilePictureUrl })
    }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || "Error updating profile picture");
  }
}

// Whether the address loads as an image; null while there is no address.
function useImageLoads(url: string) {
  const [loads, setLoads] = useState<boolean | null>(null);

  useEffect(() => {
    if (!url.trim()) {
      setLoads(null);
      return;
    }

    const img = new Image();
    img.onload = () => setLoads(true);
    img.onerror = () => setLoads(false);
    img.src = url;
  }, [url]);

  return loads;
}

const ProfilePictureChange: React.FC<ProfilePictureChangeProps> = ({
  username,
  onChanged
}) => {
  const dispatch = useDispatch();
  const inputId = useId();
  const hintId = useId();
  const [newProfilePictureUrl, setNewProfilePictureUrl] = useState<string>("");
  const isValidImage = useImageLoads(newProfilePictureUrl);

  // Handle profile picture change
  const handleProfilePictureChange = async () => {
    if (!isValidImage) {
      dispatch(
        setError({
          errorMessage: "Please enter a valid image URL",
          success: false
        })
      );
      return;
    }

    try {
      await saveProfilePicture(username, newProfilePictureUrl);
      onChanged(newProfilePictureUrl);
      dispatch(
        setError({
          errorMessage: "Profile picture updated successfully!",
          success: true
        })
      );
      setNewProfilePictureUrl("");
    } catch (err) {
      dispatch(
        setError({
          errorMessage: err.message || "Error updating profile picture",
          success: false
        })
      );
    }
  };

  return (
    <div className="profile-picture-change">
      <label htmlFor={inputId}>
        {/* The colon is shown but kept out of the input's accessible name. */}
        New Profile Picture URL<span aria-hidden="true">:</span>
      </label>
      <small id={hintId}>
        An https image address on one of: i.imgur.com,
        avatars.githubusercontent.com, lh3.googleusercontent.com,
        upload.wikimedia.org, cdn.discordapp.com, media.discordapp.net,
        images.unsplash.com (up to 300 characters).
      </small>
      <input
        id={inputId}
        aria-describedby={hintId}
        type="text"
        value={newProfilePictureUrl}
        onChange={(e) => setNewProfilePictureUrl(e.target.value)}
        placeholder="Enter new profile picture URL"
      />
      <button onClick={handleProfilePictureChange}>
        Update Profile Picture
      </button>
      {newProfilePictureUrl && isValidImage ? (
        <div className="image-preview">
          <img
            src={newProfilePictureUrl}
            alt="Preview"
            style={{ maxWidth: "300px", marginTop: "12px" }}
          />
        </div>
      ) : newProfilePictureUrl && isValidImage === false ? (
        <p style={{ color: "red" }}>
          ⚠️ Could not load image from provided URL.
        </p>
      ) : null}
    </div>
  );
};

export default ProfilePictureChange;
