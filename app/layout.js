import './globals.css';
export const metadata = { title: 'Presupuesto Nacional · Análisis fiscal', description: 'Gastos y recursos del Estado argentino con datos de Presupuesto Abierto' };
export default function RootLayout({ children }) {
  return (<html lang="es"><body>{children}</body></html>);
}
