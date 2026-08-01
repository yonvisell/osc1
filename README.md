# resonant actuator

A local, deterministic browser demonstration of a current-driven one-degree-of-freedom resonant actuator. Three schematic mechanism views share selectable time-domain, signed inertial-power, and magnitude-spectrum plots.

## Run

```sh
npm install
npm start
```

The app does not require a network connection at runtime. Presets are stored in browser local storage and can be imported or exported as JSON.

Open `http://127.0.0.1:5174/` after the production server starts. Do not open `index.html` directly with a `file://` URL; the module graph must be served over HTTP. Development mode is available separately with `npm run dev` on port 5175.

## Verify

```sh
npm run typecheck
npm test
npm run lint
npm run build
```

The current product contract is in `docs/PRODUCT.md`; numerical definitions are in `docs/PHYSICS_AND_SIGNALS.md`.
