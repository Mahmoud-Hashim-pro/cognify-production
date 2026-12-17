# Vision answer verification: image URL and account id

Captured for PR "fix(vision): keep image URLs and account ids out of AI answers".

- `before-colour.png`, `before-ocr.png`, `before-scene.png`: production, https://rafiqi-ai.vercel.app,
  signed in as the guest/test account. The answer card carries the pollinations prompt URL as
  percent-encoded text, and the scene answer greets "يا guest.test".
- `after-evidence.png`: the fixed pipeline (`ensureImageInResponse` + `cleanVisionDescription`)
  run on the same production answer strings, so the URL no longer reaches the answer body.
  The Vercel preview build for the branch succeeded, but its deployment URL is only reachable
  from the Vercel dashboard, so this is not a screenshot of a deployed preview.
