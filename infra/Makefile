# Atajos de la IaC. La alternativa sin make es el CLI directo (npx cdk ...): ver README.md.
# Uso: make <comando> [PROFILE=<perfil>] [REGION=us-east-1] [STACK=EcoClipPipeline] [CTX="-c clave=valor"]

COMMANDS := help install build bootstrap synth list diff deploy drift destroy clean

.PHONY: $(COMMANDS)
.DEFAULT_GOAL := help

$(COMMANDS):
	@node cdk.mjs $@ $(STACK) $(if $(PROFILE),--profile $(PROFILE)) $(if $(REGION),--region $(REGION)) $(CTX)
