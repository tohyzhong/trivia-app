import React from "react";

interface Props {
  formData: {
    name: string;
    username: string;
    email: string;
    subject: string;
    message: string;
  };
  onChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  /** A signed-in player's username and address are the account's own. */
  signedIn: boolean;
}

const ContactFields: React.FC<Props> = ({ formData, onChange, signedIn }) => (
  <>
    <div className="form-group">
      <label htmlFor="name">Name:</label>
      <input
        type="text"
        name="name"
        id="name"
        value={formData.name}
        onChange={onChange}
        required
      />
    </div>
    <div className="form-group">
      <label htmlFor="username">Username:</label>
      <input
        type="text"
        name="username"
        id="username"
        value={formData.username}
        onChange={onChange}
        disabled={signedIn}
      />
    </div>
    <div className="form-group">
      <label htmlFor="email">Email:</label>
      <input
        type="email"
        name="email"
        id="email"
        value={formData.email}
        onChange={onChange}
        required
        disabled={signedIn}
      />
    </div>
    <div className="form-group">
      <label htmlFor="subject">Subject:</label>
      <input
        type="text"
        name="subject"
        id="subject"
        value={formData.subject}
        onChange={onChange}
        required
      />
    </div>
    <div className="form-group">
      <label htmlFor="message">Message:</label>
      <textarea
        name="message"
        id="message"
        value={formData.message}
        onChange={onChange}
        required
      />
    </div>
  </>
);

export default ContactFields;
