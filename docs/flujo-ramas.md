# Flujo de ramas y despliegues

Decidido por Fernando el 23-12-2026.

| Rama | Entorno de Amplify | Se despliega |
| --- | --- | --- |
| `main` | `production` | Con cada merge a `main` |
| `dev` | `preview` | Con cada push a `dev`, a través del PR fijo `dev` → `main` |
| Ramas de trabajo (`fernando/*`, `mati/*`, `carli/*`) | `preview` | Cada PR tiene su propia URL, que Amplify comenta en el PR |

## Cómo se trabaja

1. Cada uno abre su rama desde `dev` y su PR **contra `dev`**, nunca contra `main`.
2. Amplify despliega el PR y comenta su URL. El revisor lo prueba ahí, no solo leyendo el código.
3. Con la revisión aprobada, el PR se fusiona a `dev`. `dev` es la rama combinatoria: junta todo lo aprobado.
4. El PR fijo `dev` → `main` muestra `dev` funcionando en su URL. **Fusionarlo es pasar a producción**: se hace solo cuando `dev` está probado y con el acuerdo del equipo.

## Reglas

- `main` es producción: nadie fusiona otra rama que no sea `dev`.
- Desde el **13-01-2027**, nadie fusiona a `main` salvo en la semana de revisiones (`CLAUDE.md`).
- El plan Basic de Amplify permite 2 entornos, así que no hay uno por PR: todos los PR usan `preview`, cada uno con su URL.
- La URL general de `preview` tiene la promoción automática apagada, para que no salte de un PR a otro. Para probar, usar la URL que Amplify comenta en cada PR.
- Los PRs que vienen de un fork necesitan que Fernando autorice cada commit (`aws amplifygen3 deployment authorize <sha>`). Por eso conviene trabajar con ramas del repo, no con forks.
- El pipeline (Step Functions, Lambdas, render) **no** tiene un entorno por PR: hay uno solo en la cuenta A y se despliega desde `dev` con CDK.
