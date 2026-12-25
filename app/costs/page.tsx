import { SCENARIOS, scenario } from "@/lib/costs";

const usd = (n: number | null) => (n == null ? "por confirmar" : `${n.toFixed(3).replace(".", ",")} USD`);

export default function Costs() {
  return (
    <section>
      <h1>Costo de operación</h1>
      <p>
        Por charla de 45 minutos con 8 clips verticales, un reel, un carrusel y un mini-sitio. Región us-east-1,
        precios consultados el 14 de diciembre de 2026. Un mes sin uso cuesta menos de 1 USD (solo S3). Un AWS Budget
        de 10 USD con alerta está pendiente de crear.
      </p>
      {SCENARIOS.map((sc) => {
        const { rows, total, known } = scenario(sc.script, sc.cheap);
        return (
          <div key={sc.name} className="cost-block">
            <h2>{sc.name}</h2>
            <table>
              <thead>
                <tr><th>Rubro</th><th>Cálculo</th><th>USD por charla</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.item}><td>{r.item}</td><td>{r.note}</td><td>{usd(r.usd)}</td></tr>
                ))}
                <tr className="total">
                  <td>Total</td>
                  <td>50 charlas al mes: {usd(total * 50)}</td>
                  <td>{known ? usd(total) : "incompleto"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        );
      })}
      <p className="note">
        GPT-5.5 no publica precio en la AWS Pricing API; se suma cuando se confirme en la consola. Los precios de
        Claude son la tarifa de Anthropic; confirmar la de Bedrock antes de publicar el artículo.
      </p>
    </section>
  );
}
