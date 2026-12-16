import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { loadSettings } from "./settings/settings";

// Load settings first, so the first frame already has the right theme.
// loadSettings never throws; at worst you get the defaults.
loadSettings().then(() => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
