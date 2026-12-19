# Deploy

The web app runs on Google App Engine and the server on Google Cloud Run.

**Already have accounts from an earlier version?** Some steps must be done once, before and after the
deploy: [Upgrade an existing installation](upgrade.md).

## Before you begin

- Install the Google Cloud CLI (`gcloud`) and sign in with `gcloud auth login`.
- Use the Google Cloud project that `.github/workflows/deployfrontend.yml` names (`project_id`), or
  your own project if you run your own copy. `gcloud config set project <project>` selects it.
- Choose a region. `npm run deploy-backend` asks for one the first time; keep the same region for
  later deploys.
- Enable billing on the project, and enable App Engine (`gcloud app create`) and Cloud Run.
- Only maintainers push the `deploy` branch, which deploys the web app.

## Run one server instance

Run exactly one server instance. Sockets and the rate-limit and wrong-code counters live in that
process's memory; a second instance would need a shared Socket.IO adapter and a shared counter store
first.

`npm run deploy-backend` does not set this limit. Set the maximum number of instances of the
Cloud Run service `backend-run` to 1 in the Google Cloud console or with `gcloud`.

## Deploy the server

1. Set the server's environment variables on the Cloud Run service. The names and their meaning are
   in [backend/.env.example](../../backend/.env.example). Set `NODE_ENV=production`, which also names
   the database.
2. From the repository root, run:

   ```bash
   npm run deploy-backend
   ```

   It builds `backend/` from source and deploys it as the Cloud Run service `backend-run`, in the
   project your `gcloud` is configured for.

No workflow deploys the server. `backend/vercel.json` is also in the repository; neither the deploy
script nor a workflow uses it.

## Deploy the web app

A push to the `deploy` branch runs `.github/workflows/deployfrontend.yml`, which builds `frontend/`
and runs `gcloud app deploy` in the project named in the workflow.

The workflow reads these repository secrets:

| Secret         | Purpose                                        |
| -------------- | ---------------------------------------------- |
| `VITE_API_URL` | Address of the server, built into the web app. |
| `NODE_ENV`     | Written to the build's `.env` file.            |
| `GCP_SA_KEY`   | Service account key the deploy signs in with.  |

Two things to know before you rely on it:

- Both the workflow and `npm run deploy-frontend` deploy the App Engine configuration
  `frontend/app.frontendstandard.yaml`. The maintainers keep this file outside the repository
  (git ignores it), so obtain it from them. A runner that only has the checkout does not have it.
  The repository uses it only as the configuration that `gcloud app deploy` receives for the web app.
- Both pass the same fixed `--version` value, so each deploy replaces that App Engine version.

To deploy from your machine, put `VITE_API_URL` in `frontend/.env`, then run from the repository root:

```bash
npm run deploy-frontend
```

## Check the deploy

1. Open the web app and sign in. If sign-in fails and the browser console reports a CORS error,
   `FRONTEND_URL` on the server is not the address the page is served from.
2. Start a solo game and answer one question.
3. If Stripe is live, confirm that the webhook deliveries succeed in the Stripe dashboard.

The [operations runbook](runbook.md) covers the external services and recurring tasks.
