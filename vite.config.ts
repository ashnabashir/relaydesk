import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "react-runtime", test: /node_modules/ },
            { name: "operations-definitions", test: /operations\/resources\// },
          ],
        },
      },
    },
  },
});
