# Eco-clip IaC (AWS CDK en Python). Uso: make <objetivo> PROFILE=<perfil> [REGION=us-east-1] [STACK=...] [CTX="-c clave=valor"]
# Ejemplos:
#   make diff PROFILE=eco-clip
#   make deploy PROFILE=eco-clip CTX="-c budgetEmail=equipo@ejemplo.com"
#   make deploy PROFILE=equipo CTX="-c existingBucket=true -c manageVocabularies=false"

PROFILE ?= default
REGION  ?= us-east-1
STACK   ?= --all
CTX     ?=
CDK_VERSION ?= 2.1150.0

ROOT := $(abspath ..)
CDK  := AWS_REGION=$(REGION) CDK_DEFAULT_REGION=$(REGION) npx -y aws-cdk@$(CDK_VERSION) --profile $(PROFILE) $(CTX)

.PHONY: help install build synth diff deploy destroy bootstrap list drift clean

help: ## Lista los objetivos
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-10s %s\n", $$1, $$2}'

.venv/.ok: requirements.txt
	python3 -m venv .venv
	.venv/bin/pip install -q -r requirements.txt
	touch $@

install: .venv/.ok ## Crea el venv con aws-cdk-lib
	cd $(ROOT) && npm ci

build: .venv/.ok ## Compila la Lambda de slide-sync (pipeline/dist/slidesync)
	cd $(ROOT) && npm run -s build:pipeline

synth: build ## Genera las plantillas en cdk.out (no toca la cuenta)
	$(CDK) synth --strict -q $(filter-out --all,$(STACK))

list: .venv/.ok ## Muestra los stacks
	$(CDK) list

diff: build ## Compara el código con lo desplegado
	$(CDK) diff $(STACK)

drift: .venv/.ok ## Detecta cambios hechos a mano en la cuenta
	$(CDK) drift $(STACK)

bootstrap: .venv/.ok ## Una vez por cuenta y región
	$(CDK) bootstrap

deploy: build ## Despliega (pide confirmación de cambios de IAM)
	$(CDK) deploy $(STACK) --require-approval broadening

destroy: .venv/.ok ## Borra los stacks (el bucket queda salvo destroyBucket=true)
	$(CDK) destroy $(STACK)

clean: ## Borra cdk.out y .build
	rm -rf cdk.out .build
