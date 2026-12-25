import React, { useState } from "react";
import { motion } from "framer-motion";
import "../../styles/contactform.css";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { useRequestAction } from "../../hooks/useRequestAction";
import ActionButton from "../ActionButton";
import ContactFields from "./ContactFields";

const SUPPORT_EMAIL = "therizzquiz@gmail.com";

const ContactForm = () => {
  const user = useSelector((state: RootState) => state.user);
  const { busy, send } = useRequestAction();

  const emptyForm = () => ({
    name: "",
    username: user.isAuthenticated ? user.username : "",
    email: user.isAuthenticated ? user.email : "",
    subject: "",
    message: ""
  });
  const [formData, setFormData] = useState(emptyForm);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prevState) => ({
      ...prevState,
      [name]: value
    }));
  };

  // The address field is `type="email"`, so the browser checks it; the server checks it again.
  const handleSubmit = async (e) => {
    e.preventDefault();

    const sent = await send("/api/settings/contact", {
      method: "POST",
      body: formData,
      fallback: "Failed to send your message. Please try again later.",
      success: "Your message has been sent!"
    });
    if (sent) setFormData(emptyForm());
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="contact-form-container">
        <h2>Contact Us</h2>
        <div className="send-email-container">
          <a>Email us at:&nbsp;</a>
          <a className="send-email-prompt" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
        </div>
        <p className="takedown-line">
          If a picture or question infringes your rights, tell us here and name
          the question; we remove it within 3 business days.
        </p>
        <form className="contact-form" onSubmit={handleSubmit}>
          <ContactFields
            formData={formData}
            onChange={handleChange}
            signedIn={user.isAuthenticated}
          />
          <ActionButton type="submit" variant="success" busy={busy}>
            Send Message
          </ActionButton>
        </form>
      </div>
    </motion.div>
  );
};

export default ContactForm;
