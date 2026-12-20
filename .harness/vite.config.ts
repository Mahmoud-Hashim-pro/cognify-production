import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
const R='/tmp/Rafiqi';
export default defineConfig({
  root: R,
  define:{__BUILD_ID__:'"h"'},
  plugins:[react(),tailwindcss()],
  resolve:{alias:[
    {find:/^firebase\/firestore$/,replacement:path.join(R,'.harness/mockFirestore.ts')},
    {find:/^firebase\/auth$/,replacement:path.join(R,'.harness/mockAuth.ts')},
    {find:/^(\.\.?\/)+lib\/firebase$/,replacement:path.join(R,'.harness/mockFirebaseLib.ts')},
    {find:/^\.\/firebase$/,replacement:path.join(R,'.harness/mockFirebaseLib.ts')},
  ]},
  server:{port:5199,fs:{allow:[R]}},
});
