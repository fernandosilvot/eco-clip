#!/usr/bin/env python3
"""App CDK de Eco-clip: dos stacks, datos (EcoClipStorage) y pipeline (EcoClipPipeline).

Cuenta y región salen del perfil de AWS con el que se corre `cdk` (ver cdk.mjs).
Parámetros por contexto (`-c clave=valor` o cdk.json): ver infra/README.md.
"""
import json
import os

import aws_cdk as cdk

from eco_clip_infra.pipeline_stack import PipelineStack
from eco_clip_infra.storage_stack import StorageStack

app = cdk.App()


def ctx(key: str, default=None):
    value = app.node.try_get_context(key)
    if value is None:
        return default
    # Desde la línea de comandos todo llega como texto.
    if isinstance(value, str) and value.strip()[:1] in ("[", "{"):
        return json.loads(value)
    # Listas también separadas por comas: Windows PowerShell 5.1 se come las comillas de un JSON.
    if isinstance(value, str) and isinstance(default, list):
        return [item.strip() for item in value.split(",") if item.strip()]
    if isinstance(value, str) and value.lower() in ("true", "false"):
        return value.lower() == "true"
    return value


account = os.environ.get("CDK_DEFAULT_ACCOUNT")
region = os.environ.get("CDK_DEFAULT_REGION") or ctx("region", "us-east-1")
env = cdk.Environment(account=account, region=region)

bucket_name = ctx("bucketName") or f"eco-clip-media-{account or cdk.Aws.ACCOUNT_ID}"

storage = StorageStack(
    app,
    "EcoClipStorage",
    env=env,
    description="Eco-clip: bucket de medios, vocabularios de Transcribe y Budget",
    bucket_name=bucket_name,
    existing_bucket=ctx("existingBucket", True),
    destroy_bucket=ctx("destroyBucket", False),
    lifecycle_days=int(ctx("lifecycleDays", 60)),
    language_code=ctx("languageCode", "es-US"),
    manage_vocabularies=ctx("manageVocabularies", True),
    budget_usd=float(ctx("budgetUsd", 10)),
    budget_email=ctx("budgetEmail", ""),
)

pipeline = PipelineStack(
    app,
    "EcoClipPipeline",
    env=env,
    description="Eco-clip: Step Functions + Lambda slide-sync + EventBridge (desde pipeline/template.yaml)",
    bucket_name=bucket_name,
    # Sin -c modelId=... manda el default de pipeline/template.yaml (Ergo, provisorio
    # hasta el voto con las 3 charlas). Así la plantilla es la única fuente del modelo.
    model_id=ctx("modelId"),
    bedrock_models=ctx("bedrockModels", ["us.amazon.ergo-1.0", "us.amazon.nova-2-lite-v1:0"]),
    template_parameters={
        "SlideImageMaxSide": ctx("slideImageMaxSide"),
        "RenderStackName": ctx("renderStackName"),
        "RenderFps": ctx("renderFps"),
        "RenderWidth": ctx("renderWidth"),
        "RenderHeight": ctx("renderHeight"),
        "RenderMaxConcurrency": ctx("renderMaxConcurrency"),
        "RenderMaxParallelChunks": ctx("renderMaxParallelChunks"),
    },
)
# El pipeline usa el bucket por nombre (sin exports entre stacks), pero tiene que
# existir antes y mandar eventos a EventBridge.
pipeline.add_stack_dependency(storage)

for stack in (storage, pipeline):
    cdk.Tags.of(stack).add("project", "eco-clip")

app.synth()
