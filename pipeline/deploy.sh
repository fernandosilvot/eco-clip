#!/usr/bin/env bash
# Despliega el pipeline de Eco-clip (Step Functions + Lambda + regla de EventBridge) en us-east-1.
# RENDER_STACK_NAME (opcional): stack de HyperFrames ya desplegado; sin él, no se renderizan clips.
# Crea roles de IAM: correrlo solo con el visto bueno del equipo (ver CLAUDE.md).
set -euo pipefail

REGION=us-east-1
STACK=eco-clip-pipeline
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
BUCKET="eco-clip-media-${ACCOUNT}"
cd "$(dirname "$0")/.."

npm run -s build:pipeline

aws cloudformation package \
  --region "$REGION" \
  --template-file pipeline/template.yaml \
  --s3-bucket "$BUCKET" --s3-prefix deploy/pipeline \
  --output-template-file pipeline/dist/packaged.yaml

aws cloudformation deploy \
  --region "$REGION" \
  --stack-name "$STACK" \
  --template-file pipeline/dist/packaged.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides "BucketName=${BUCKET}" ${RENDER_STACK_NAME:+"RenderStackName=${RENDER_STACK_NAME}"} \
  --tags project=eco-clip

# El bucket manda sus eventos a EventBridge (necesario para la regla).
# Solo se agrega si el bucket no tiene otras notificaciones, para no pisarlas.
current=$(aws s3api get-bucket-notification-configuration --bucket "$BUCKET" --region "$REGION" --output json)
if [ -z "$current" ] || [ "$current" = "{}" ]; then
  aws s3api put-bucket-notification-configuration --bucket "$BUCKET" --region "$REGION" \
    --notification-configuration '{"EventBridgeConfiguration":{}}'
elif ! grep -q EventBridgeConfiguration <<<"$current"; then
  echo "El bucket ya tiene notificaciones: agrega EventBridgeConfiguration a mano." >&2
  exit 1
fi

aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" \
  --query "Stacks[0].Outputs" --output table
