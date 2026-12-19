# Presupuesto Nacional Argentino · análisis fiscal

Dashboard Next.js sobre la API de [Presupuesto Abierto](https://presupuesto-abierto.argentina.apidocs.ar/): recursos, crédito/gasto y transversal financiero, con gráficos, KPIs de ejecución y consulta libre.

## Uso local
```bash
npm install
cp .env.example .env.local   # pegá tu token en PRESUPUESTO_TOKEN
npm run dev
```

## Deploy en Vercel
1. Subí el repo a GitHub. 2. En Vercel: *Add New → Project* → importá el repo.
3. *Settings → Environment Variables*: `PRESUPUESTO_TOKEN` = tu token. 4. Deploy.

El token vive solo en el servidor (`app/api/[endpoint]/route.js` hace de proxy). No lo commitees.
Para agregar vistas, editá el objeto `VIEWS` en `app/page.js`.
