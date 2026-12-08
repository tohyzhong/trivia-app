import "./testEnv.js";
import supertest from "supertest";
import app from "../../server.js";

export const request = supertest(app);
