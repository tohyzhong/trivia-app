import express from "express";

// The routers every lobby route file registers on, one per mount, so each mount has a flat route table.
export default express.Router();
// The paths only knowledge lobbies use.
export const knowledgeRouter = express.Router();
