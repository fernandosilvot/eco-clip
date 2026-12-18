"""Datos de Eco-clip: bucket de medios, vocabularios de Transcribe y Budget.

Va en un stack aparte del pipeline porque es estado: se puede borrar y volver a
crear el pipeline sin tocar los medios.
"""
from pathlib import Path

from aws_cdk import (
    CfnOutput,
    Duration,
    RemovalPolicy,
    Stack,
    aws_budgets as budgets,
    aws_iam as iam,
    aws_s3 as s3,
    custom_resources as cr,
)
from constructs import Construct

VOCAB_DIR = Path(__file__).resolve().parent.parent / "vocab"


class StorageStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        *,
        bucket_name: str,
        existing_bucket: bool,
        destroy_bucket: bool,
        lifecycle_days: int,
        language_code: str,
        manage_vocabularies: bool,
        budget_usd: float,
        budget_email: str,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # ---------- Bucket de medios ----------
        if existing_bucket:
            # Cuenta donde el bucket ya existe (creado a mano): no se administra,
            # solo se le activa el envío de eventos a EventBridge. El custom
            # resource de CDK conserva las notificaciones que ya tenga.
            self.bucket = s3.Bucket.from_bucket_name(self, "MediaBucket", bucket_name)
            self.bucket.enable_event_bridge_notification()
        else:
            # Lifecycle solo sobre lo crudo y lo intermedio: talks/, renders/ y vocab/
            # (lo que muestra la web, la demo y los vocabularios) no vencen.
            expiring = ["raw/", "transcripts/", "jobs/", "deploy/"]
            self.bucket = s3.Bucket(
                self,
                "MediaBucket",
                bucket_name=bucket_name,
                block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
                encryption=s3.BucketEncryption.S3_MANAGED,
                enforce_ssl=True,
                object_ownership=s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
                event_bridge_enabled=True,
                # Mismas reglas (IDs y días) que el bucket real de la cuenta A desde el 17-12:
                # una por prefijo y una aparte que aborta subidas incompletas en todo el bucket.
                lifecycle_rules=[
                    s3.LifecycleRule(
                        id=f"vencer-{p.rstrip('/')}",
                        prefix=p,
                        expiration=Duration.days(lifecycle_days),
                    )
                    for p in expiring
                ]
                + [
                    s3.LifecycleRule(
                        id="abortar-multipart",
                        abort_incomplete_multipart_upload_after=Duration.days(1),
                    )
                ],
                removal_policy=RemovalPolicy.DESTROY if destroy_bucket else RemovalPolicy.RETAIN,
                auto_delete_objects=destroy_bucket,
            )

        CfnOutput(self, "BucketName", value=self.bucket.bucket_name)

        # ---------- Vocabularios de Transcribe ----------
        # CloudFormation no tiene recurso para vocabularios: se crean con un
        # custom resource que llama a la API. Un archivo vocab/<nombre>.txt
        # (una frase por línea) = un vocabulario <nombre>.
        # En una cuenta donde ya existen (creados a mano), usar -c manageVocabularies=false.
        for path in sorted(VOCAB_DIR.glob("*.txt")) if manage_vocabularies else []:
            self._vocabulary(path.stem, path, language_code)

        # ---------- Budget (opcional) ----------
        # Sin filtro: la cuenta es del proyecto, así que mide todo su gasto. Un filtro por
        # tag casi no contaría nada (Bedrock on-demand y Transcribe no llevan el tag, y
        # habría que activarlo como cost allocation tag en Billing).
        if budget_email:
            budgets.CfnBudget(
                self,
                "Budget",
                budget=budgets.CfnBudget.BudgetDataProperty(
                    budget_name="eco-clip-cuenta",
                    budget_type="COST",
                    time_unit="MONTHLY",
                    budget_limit=budgets.CfnBudget.SpendProperty(amount=budget_usd, unit="USD"),
                ),
                notifications_with_subscribers=[
                    budgets.CfnBudget.NotificationWithSubscribersProperty(
                        notification=budgets.CfnBudget.NotificationProperty(
                            comparison_operator="GREATER_THAN",
                            notification_type=kind,
                            threshold=pct,
                            threshold_type="PERCENTAGE",
                        ),
                        subscribers=[
                            budgets.CfnBudget.SubscriberProperty(address=budget_email, subscription_type="EMAIL")
                        ],
                    )
                    for kind, pct in (("ACTUAL", 80), ("FORECASTED", 100))
                ],
            )

    def _vocabulary(self, name: str, path: Path, language_code: str) -> None:
        phrases = [line.strip() for line in path.read_text(encoding="utf-8").splitlines()]
        phrases = [p for p in phrases if p and not p.startswith("#")]
        params = {"VocabularyName": name, "LanguageCode": language_code, "Phrases": phrases}
        arn = f"arn:aws:transcribe:{self.region}:{self.account}:vocabulary/{name}"
        cr.AwsCustomResource(
            self,
            f"Vocabulary-{name}",
            on_create=cr.AwsSdkCall(
                service="Transcribe",
                action="createVocabulary",
                parameters=params,
                physical_resource_id=cr.PhysicalResourceId.of(name),
            ),
            on_update=cr.AwsSdkCall(
                service="Transcribe",
                action="updateVocabulary",
                parameters=params,
                physical_resource_id=cr.PhysicalResourceId.of(name),
            ),
            on_delete=cr.AwsSdkCall(
                service="Transcribe",
                action="deleteVocabulary",
                parameters={"VocabularyName": name},
                ignore_error_codes_matching="NotFoundException|BadRequestException",
            ),
            policy=cr.AwsCustomResourcePolicy.from_statements(
                [
                    iam.PolicyStatement(
                        actions=[
                            "transcribe:CreateVocabulary",
                            "transcribe:UpdateVocabulary",
                            "transcribe:DeleteVocabulary",
                        ],
                        resources=[arn],
                    )
                ]
            ),
            install_latest_aws_sdk=False,
        )
