# Decisiones del equipo

## 14 de diciembre de 2026 (mensaje de Matías)

1. **Región:** `us-east-1` fija en todos los comandos y en el README, por disponibilidad, DR, precio y cantidad de servicios. Se corrigieron los comandos de la investigación que decían `us-east-2`.
2. **Modelos:** Nova 2 Lite deja de ser el modelo fijo, pero sigue como candidato (actualización de las 14:45: "si Nova funciona bien, lo usamos"). Converse API con modelo configurable por tarea. Opciones: Claude Sonnet 5.5 (guion), Claude Haiku 5.5 (tareas baratas), OpenAI GPT-5.5 y Amazon Ergo 1.0. IDs verificados en us-east-1 el 14-12-2026. Costo por charla recalculado: 0,96 USD con Sonnet + Haiku, 0,84 USD solo con Ergo, 0,77 USD solo con Nova 2 Lite (antes 0,74 con la estimación vieja).
   El modelo final sale de la comparación de S1 (ver `docs/plan.md`).
3. **Skills:** un solo motor de video, HyperFrames. Salen las skills de Remotion; Remotion queda solo como Plan B. Entran `apple-design`, `frontend-design` y `carrusel-generico`. Se mantienen `aws-amplify`, `amazon-bedrock`, `aws-serverless` y `aws-step-functions`.
4. **Pruebas del día 1:** primera llamada a cada modelo y verificar que el backend de Amplify no se pause. Resultado en `docs/plan.md`.

## 15 de diciembre de 2026 (Carli, pruebas del 14-12 en la cuenta 447924811196)

5. **Modelos por defecto:** Ergo 1.0 para slide-sync; Nova 2 Lite para guion y tareas baratas. Claude (Sonnet y Haiku 5.5) y GPT-5.5 quedan fuera por defecto: Bedrock responde `AccessDeniedException: not available for this account` en las dos cuentas, incluso después de aceptar el acuerdo de Marketplace de Haiku (solo cobro por uso). Medición en `docs/mediciones-modelos.md`.
6. **Reparto del guion Ergo/Nova sujeto a un voto a ciegas** del equipo: solo se midió JSON válido y citas literales, no la calidad de los momentos elegidos.

## Pendientes de decidir

- Nombre final: en votación (Eco, Eco-clip, Bis, Encore, Slidesync). El repo usa `eco-clip` como nombre de trabajo.
- Origen de las skills `apple-design`, `frontend-design` y `carrusel-generico`: confirmar de qué repo se instalan.
- Cuenta AWS del equipo: confirmar cuál se usa para el hackathon.
