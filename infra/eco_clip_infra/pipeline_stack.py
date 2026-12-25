"""Pipeline de Eco-clip: importa pipeline/template.yaml tal cual con CfnInclude.

La plantilla sigue siendo la fuente de verdad de la state machine, la Lambda de
slide-sync, los roles y la regla de EventBridge. Acá solo se resuelve lo que antes
hacía `aws cloudformation package` (código de la Lambda y definición ASL) y se
agregan los permisos de Bedrock para los modelos del proyecto.
"""
from pathlib import Path

from aws_cdk import (
    CfnOutput,
    Stack,
    aws_iam as iam,
    aws_s3_assets as s3_assets,
    cloudformation_include as cfn_inc,
)
from constructs import Construct

PIPELINE_DIR = Path(__file__).resolve().parents[2] / "pipeline"
TEMPLATE = PIPELINE_DIR / "template.yaml"
ASL = PIPELINE_DIR / "statemachine.asl.json"
SLIDESYNC_DIST = PIPELINE_DIR / "dist" / "slidesync"
BUILD_DIR = Path(__file__).resolve().parents[1] / ".build"

# Propiedades con rutas locales que resolvía `cloudformation package`. CfnInclude
# no las acepta como texto: se reemplazan por un valor válido y después se pisan
# con el asset y la definición reales.
LOCAL_PATHS = {
    "      Code: dist/slidesync\n": '      Code: { ZipFile: "placeholder" }\n',
    "      DefinitionS3Location: statemachine.asl.json\n": '      DefinitionString: "{}"\n',
}


def includable_template() -> Path:
    text = TEMPLATE.read_text(encoding="utf-8")
    for old, new in LOCAL_PATHS.items():
        if old not in text:
            raise SystemExit(f"pipeline/template.yaml cambió: no encuentro {old.strip()!r}. Actualizar LOCAL_PATHS.")
        text = text.replace(old, new)
    BUILD_DIR.mkdir(exist_ok=True)
    out = BUILD_DIR / "template.yaml"
    out.write_text(text, encoding="utf-8")
    return out


def bedrock_resources(stack: Stack, model_ids: list[str]) -> list[str]:
    """ARNs para invocar perfiles de inferencia us. y los modelos base a los que enrutan."""
    arns: list[str] = []
    for model_id in model_ids:
        foundation = model_id.split(".", 1)[1] if model_id.startswith(("us.", "global.")) else model_id
        arns.append(f"arn:aws:bedrock:{stack.region}:{stack.account}:inference-profile/{model_id}")
        # El perfil us. enruta a us-east-1, us-east-2 o us-west-2.
        arns.append(f"arn:aws:bedrock:*::foundation-model/{foundation}")
    return arns


class PipelineStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        *,
        bucket_name: str,
        model_id: str | None,
        bedrock_models: list[str],
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        if not (SLIDESYNC_DIST / "index.mjs").exists():
            raise SystemExit(
                f"Falta {SLIDESYNC_DIST}/index.mjs: correr `npm run build:pipeline` en la raíz del repo antes de synth."
            )

        template = cfn_inc.CfnInclude(
            self,
            "Template",
            template_file=str(includable_template()),
            # ModelId solo se pasa si se pidió por contexto: si no, queda el Default de la plantilla.
            parameters={"BucketName": bucket_name, **({"ModelId": model_id} if model_id else {})},
        )

        # ---------- Código de la Lambda (antes: cloudformation package) ----------
        code = s3_assets.Asset(self, "SlideSyncCode", path=str(SLIDESYNC_DIST))
        fn = template.get_resource("SlideSyncFunction")
        fn.add_property_deletion_override("Code.ZipFile")
        fn.add_property_override("Code.S3Bucket", code.s3_bucket_name)
        fn.add_property_override("Code.S3Key", code.s3_object_key)

        # ---------- Definición de la state machine, embebida en la plantilla ----------
        sm = template.get_resource("StateMachine")
        sm.add_property_override("DefinitionString", ASL.read_text(encoding="utf-8"))

        # ---------- Bedrock: Ergo y Nova 2 Lite (o lo que diga el contexto) ----------
        # La plantilla ya da InvokeModel sobre ModelId; esto suma los demás modelos
        # para poder cambiar MODEL_ID sin redeploy de IAM.
        slidesync_role = template.get_resource("SlideSyncRole")
        invoke = iam.PolicyStatement(
            sid="InvokeEcoClipModels",
            actions=["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
            resources=bedrock_resources(self, bedrock_models),
        )
        iam.CfnPolicy(
            self,
            "SlideSyncBedrockModels",
            policy_name="bedrock-models",
            roles=[slidesync_role.ref],
            policy_document=iam.PolicyDocument(statements=[invoke]),
        )

        # Política reutilizable para otros roles (por ejemplo, el rol de cómputo de
        # Amplify, hoy con InvokeModel denegado). No se adjunta sola: es un cambio
        # de IAM que el equipo hace a mano (CLAUDE.md).
        managed = iam.ManagedPolicy(
            self,
            "BedrockInvokePolicy",
            managed_policy_name=f"eco-clip-bedrock-invoke-{self.region}",
            description="Eco-clip: InvokeModel sobre los modelos del proyecto (perfiles us.)",
            statements=[invoke],
        )

        CfnOutput(self, "BedrockInvokePolicyArn", value=managed.managed_policy_arn)
        CfnOutput(self, "SlideSyncAsset", value=code.s3_object_url)
