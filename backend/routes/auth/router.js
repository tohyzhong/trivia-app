import express from "express";

// The one router every auth route file registers on, so the app mounts a single flat route table.
export default express.Router();
