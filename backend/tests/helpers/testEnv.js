// Dummy configuration so the suite never reads a developer .env or shell secret. Import before the app.
process.env.JWT_SECRET = "test-secret";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
process.env.EMAIL_USER = "test@example.test";
process.env.EMAIL_PASS = "dummy";
process.env.FRONTEND_URL = "http://localhost:5173";
// Fixture users are hashed at cost 4; a login upgrades them to this cost, which stays cheap here.
process.env.BCRYPT_COST = "5";
// The AI judge stays off whatever a developer has set; a file that needs it turns a fake on.
process.env.JEV_ENABLED = "false";
