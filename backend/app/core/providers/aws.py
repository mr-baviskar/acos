"""
Aravanta Cloud OS — AWS Cloud Provider Driver
Calls real AWS APIs via boto3 with mandatory tagging, idempotency, and error handling.
"""
from typing import Dict, Any, Tuple, Optional, List
from datetime import datetime
try:
    import boto3
    from botocore.exceptions import ClientError, EndpointConnectionError, NoCredentialsError
except ImportError:
    boto3 = None
    class ClientError(Exception): pass             # type: ignore
    class EndpointConnectionError(Exception): pass # type: ignore
    class NoCredentialsError(Exception): pass      # type: ignore

try:
    import dns.resolver
except ImportError:
    dns = None

from .base import (
    BaseCloudProvider,
    BaseComputeDriver,
    BaseNetworkDriver,
    BaseDNSDriver
)

# Aravanta platform size ids -> real EC2 instance types.
ARV_TO_EC2_INSTANCE_TYPE: Dict[str, str] = {
    "arv.nano": "t3.nano",
    "arv.micro": "t3.micro",
    "arv.small": "t3.small",
    "arv.medium": "t3.medium",
    "arv.large": "t3.large",
    "arv.xlarge": "t3.xlarge",
    "arv.2xlarge": "t3.2xlarge",
    "arv.compute.medium": "c7i.large",
    "arv.compute.large": "c7i.xlarge",
    "arv.memory.large": "r7i.large",
    "arv.memory.xlarge": "r7i.xlarge",
    "arv.gpu.medium": "g5.xlarge",
}

# Aravanta console region ids -> real AWS region names.
ARV_TO_AWS_REGION: Dict[str, str] = {
    "arv-us-east-1": "us-east-1",
    "arv-us-west-2": "us-west-2",
    "arv-eu-west-1": "eu-west-1",
    "arv-ap-south-1": "ap-south-1",
    "arv-ap-southeast-1": "ap-southeast-1",
}


def resolve_aws_region(region: Optional[str]) -> Optional[str]:
    """Map an Aravanta region id / raw AWS region to a real AWS region name."""
    if not region:
        return None
    key = str(region).strip().lower()
    return ARV_TO_AWS_REGION.get(key, key)


# Per-OS AMI lookup sources. The SSM path is a public AWS parameter resolved live
# in the caller's own region; describe_images is the fallback. No AMI id is
# hardcoded anywhere, so this stays correct in every region.
_AMI_SOURCES: List[Tuple[str, Dict[str, Any]]] = [
    ("ubuntu 22.04", {
        "ssm": "/aws/service/canonical/ubuntu/server/22.04/stable/current/amd64/hvm/ebs-gp2/ami-id",
        "owners": ["099720109477"],
        "name": "ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*",
    }),
    ("ubuntu 24.04", {
        "ssm": "/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id",
        "owners": ["099720109477"],
        "name": "ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*",
    }),
    ("amazon linux 2023", {
        "ssm": "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64",
        "owners": ["137112412989"],
        "name": "al2023-ami-2023*-x86_64",
    }),
    ("debian 12", {
        "ssm": "/aws/service/debian/release/12/latest/amd64",
        "owners": ["136693071363"],
        "name": "debian-12-amd64-*",
    }),
]


def _ami_source_for(os_image: Optional[str]) -> Optional[Dict[str, Any]]:
    osi = str(os_image or "").strip().lower()
    return next((s for key, s in _AMI_SOURCES if key in osi), None)


def has_aws_ami(os_image: Optional[str]) -> bool:
    """Whether a real AMI can be resolved for this OS image name (no guesswork)."""
    return _ami_source_for(os_image) is not None


def resolve_ami_id(ec2_client, ssm_client, spec: Dict[str, Any]) -> str:
    """Resolve a real AMI id for the requested OS in the client's own region.

    Order: explicit spec['ami_id'] -> public AWS SSM parameter -> describe_images.
    Raises ValueError instead of guessing, so the caller records an honest FAILED.
    """
    explicit = spec.get("ami_id")
    if explicit:
        return explicit

    source = _ami_source_for(spec.get("os_image") or "ubuntu 22.04")
    if source is None:
        raise ValueError(
            f"No AMI mapping for OS image '{spec.get('os_image')}'. Supported: Ubuntu 22.04 LTS, "
            f"Ubuntu 24.04 LTS, Amazon Linux 2023, Debian 12 Bookworm. Pass an explicit ami_id to override."
        )

    if ssm_client is not None:
        try:
            value = ssm_client.get_parameter(Name=source["ssm"])["Parameter"]["Value"]
            if value:
                return value
        except Exception:
            pass

    resp = ec2_client.describe_images(
        Owners=source["owners"],
        Filters=[
            {"Name": "name", "Values": [source["name"]]},
            {"Name": "state", "Values": ["available"]},
        ],
    )
    images = sorted(resp.get("Images", []), key=lambda i: i.get("CreationDate", ""), reverse=True)
    if not images:
        raise ValueError(
            f"No '{spec.get('os_image')}' AMI found in this AWS region. Pass an explicit ami_id."
        )
    return images[0]["ImageId"]


class AWSComputeDriver(BaseComputeDriver):
    def __init__(self, ec2_client=None, ssm_client=None):
        self.ec2 = ec2_client
        self.ssm = ssm_client

    def create(self, spec: Dict[str, Any], idempotency_key: str) -> Dict[str, Any]:
        """Runs a real EC2 instance with Aravanta tags and idempotency token."""
        if self.ec2 is None:
            return {
                "status": "AWAITING_PROVIDER_SETUP",
                "message": "AWS EC2 client is not configured or available."
            }

        try:
            image_id = resolve_ami_id(self.ec2, self.ssm, spec)
        except ValueError as e:
            # No AMI could be resolved for this OS in this region — record an honest
            # FAILED instead of silently launching an unrelated hardcoded AMI.
            return {"status": "FAILED", "error": str(e)}

        requested_type = spec.get("instance_type") or "t3.micro"
        instance_type = ARV_TO_EC2_INSTANCE_TYPE.get(requested_type, requested_type)
        resource_id = spec.get("resource_id", "inst-unknown")

        tags = [
            {"Key": "managed-by", "Value": "aravanta"},
            {"Key": "aravanta-resource-id", "Value": str(resource_id)},
            {"Key": "Name", "Value": spec.get("name", "aravanta-vm")}
        ]
        if spec.get("is_test"):
            tags.append({"Key": "aravanta-test", "Value": "true"})

        kwargs = {
            "ImageId": image_id,
            "InstanceType": instance_type,
            "MinCount": 1,
            "MaxCount": 1,
            "ClientToken": str(idempotency_key)[:64],
            "TagSpecifications": [
                {"ResourceType": "instance", "Tags": tags}
            ]
        }
        if spec.get("key_name"):
            public_key = spec.get("key_public_key")
            if public_key:
                imp = self.import_key_pair(spec["key_name"], public_key)
                if imp.get("status") != "AVAILABLE":
                    return {
                        "status": "FAILED",
                        "error": f"Could not register key pair '{spec['key_name']}' with AWS: "
                                 f"{imp.get('error') or imp.get('message') or imp}",
                    }
            kwargs["KeyName"] = spec["key_name"]
        if spec.get("subnet_id"):
            kwargs["SubnetId"] = spec["subnet_id"]

        resp = self.ec2.run_instances(**kwargs)
        instance = resp["Instances"][0]
        return {
            "provider_resource_id": instance["InstanceId"],
            "status": "PROVISIONING",
            "private_ip": instance.get("PrivateIpAddress"),
            "public_ip": instance.get("PublicIpAddress"),
            "raw_state": instance["State"]["Name"]
        }

    def start(self, provider_resource_id: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {"provider_resource_id": provider_resource_id, "status": "FAILED", "error": "AWS EC2 client unavailable"}
        resp = self.ec2.start_instances(InstanceIds=[provider_resource_id])
        state = resp["StartingInstances"][0]["CurrentState"]["Name"]
        return {"provider_resource_id": provider_resource_id, "raw_state": state, "status": "STARTING"}

    def stop(self, provider_resource_id: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {"provider_resource_id": provider_resource_id, "status": "FAILED", "error": "AWS EC2 client unavailable"}
        resp = self.ec2.stop_instances(InstanceIds=[provider_resource_id])
        state = resp["StoppingInstances"][0]["CurrentState"]["Name"]
        return {"provider_resource_id": provider_resource_id, "raw_state": state, "status": "STOPPING"}

    def restart(self, provider_resource_id: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {"provider_resource_id": provider_resource_id, "status": "FAILED", "error": "AWS EC2 client unavailable"}
        self.ec2.reboot_instances(InstanceIds=[provider_resource_id])
        return {"provider_resource_id": provider_resource_id, "status": "STARTING"}

    def delete(self, provider_resource_id: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {"provider_resource_id": provider_resource_id, "status": "DELETED"}
        resp = self.ec2.terminate_instances(InstanceIds=[provider_resource_id])
        state = resp["TerminatingInstances"][0]["CurrentState"]["Name"]
        return {"provider_resource_id": provider_resource_id, "raw_state": state, "status": "DELETING"}

    def get_status(self, provider_resource_id: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {"status": "UNKNOWN", "observed_at": datetime.utcnow().isoformat(), "error": "AWS EC2 client unavailable"}
        try:
            resp = self.ec2.describe_instances(InstanceIds=[provider_resource_id])
            reservations = resp.get("Reservations", [])
            if not reservations or not reservations[0].get("Instances"):
                return {"status": "MISSING_AT_PROVIDER", "observed_at": datetime.utcnow().isoformat()}

            inst = reservations[0]["Instances"][0]
            raw_state = inst["State"]["Name"].lower()
            state_map = {
                "running": "RUNNING",
                "stopped": "STOPPED",
                "stopping": "STOPPING",
                "pending": "PROVISIONING",
                "shutting-down": "DELETING",
                "terminated": "DELETED"
            }
            return {
                "status": state_map.get(raw_state, "UNKNOWN"),
                "raw_state": raw_state,
                "private_ip": inst.get("PrivateIpAddress"),
                "public_ip": inst.get("PublicIpAddress"),
                "observed_at": datetime.utcnow().isoformat()
            }
        except ClientError as e:
            if "InvalidInstanceID.NotFound" in str(e):
                return {"status": "MISSING_AT_PROVIDER", "observed_at": datetime.utcnow().isoformat()}
            raise

    def import_key_pair(self, key_name: str, public_key: str) -> Dict[str, Any]:
        """Registers an OpenSSH public key with AWS so EC2 accepts it as KeyName.

        Idempotent: an already-imported key name is reported as available.
        """
        if self.ec2 is None:
            return {"status": "AWAITING_PROVIDER_SETUP", "message": "AWS EC2 client is not configured or available."}
        try:
            resp = self.ec2.import_key_pair(
                KeyName=key_name,
                PublicKeyMaterial=public_key.encode("utf-8"),
            )
            return {
                "status": "AVAILABLE",
                "key_name": resp.get("KeyName", key_name),
                "key_fingerprint": resp.get("KeyFingerprint"),
            }
        except ClientError as e:
            if "InvalidKeyPair.Duplicate" in str(e):
                return {"status": "AVAILABLE", "key_name": key_name, "key_fingerprint": None,
                        "note": "Key pair already exists in this AWS account/region."}
            raise


class AWSNetworkDriver(BaseNetworkDriver):
    def __init__(self, ec2_client=None):
        self.ec2 = ec2_client

    def create_vpc(self, cidr: str, name: str, idempotency_key: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {
                "status": "AWAITING_PROVIDER_SETUP",
                "message": "AWS EC2 client is not configured or available."
            }
        resp = self.ec2.create_vpc(
            CidrBlock=cidr,
            TagSpecifications=[{
                "ResourceType": "vpc",
                "Tags": [
                    {"Key": "managed-by", "Value": "aravanta"},
                    {"Key": "Name", "Value": name}
                ]
            }]
        )
        vpc = resp["Vpc"]
        return {
            "provider_resource_id": vpc["VpcId"],
            "cidr_block": vpc["CidrBlock"],
            "status": "AVAILABLE" if vpc["State"] == "available" else "PROVISIONING"
        }

    def create_subnet(self, vpc_id: str, cidr: str, name: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {
                "status": "AWAITING_PROVIDER_SETUP",
                "message": "AWS EC2 client is not configured or available."
            }
        resp = self.ec2.create_subnet(
            VpcId=vpc_id,
            CidrBlock=cidr,
            TagSpecifications=[{
                "ResourceType": "subnet",
                "Tags": [
                    {"Key": "managed-by", "Value": "aravanta"},
                    {"Key": "Name", "Value": name}
                ]
            }]
        )
        sub = resp["Subnet"]
        return {
            "provider_resource_id": sub["SubnetId"],
            "cidr_block": sub["CidrBlock"],
            "status": "AVAILABLE" if sub["State"] == "available" else "PROVISIONING"
        }

    def delete_vpc(self, provider_vpc_id: str) -> Dict[str, Any]:
        if self.ec2 is None:
            return {"provider_resource_id": provider_vpc_id, "status": "DELETED"}
        self.ec2.delete_vpc(VpcId=provider_vpc_id)
        return {"provider_resource_id": provider_vpc_id, "status": "DELETED"}


class AWSCloudProvider(BaseCloudProvider):
    name = "AWS"

    def __init__(self, credentials: Optional[Dict[str, Any]] = None):
        self.credentials = credentials or {}
        self.region = self.credentials.get("region") or self.credentials.get("aws_region") or "ap-south-1"
        self._sts_client = None
        self._ec2_client = None
        self._ssm_client = None

    def _get_client(self, service: str):
        if boto3 is None:
            raise RuntimeError("The 'boto3' Python package is not installed on this backend environment.")
        kwargs = {"region_name": self.region}
        key_id = self.credentials.get("aws_access_key_id") or self.credentials.get("access_key_id")
        sec_key = self.credentials.get("aws_secret_access_key") or self.credentials.get("secret_access_key")
        session_token = self.credentials.get("aws_session_token")
        if key_id and sec_key:
            kwargs["aws_access_key_id"] = key_id
            kwargs["aws_secret_access_key"] = sec_key
            if session_token:
                kwargs["aws_session_token"] = session_token
        return boto3.client(service, **kwargs)

    @property
    def compute(self) -> AWSComputeDriver:
        if not self._ec2_client:
            try:
                self._ec2_client = self._get_client("ec2")
            except Exception:
                pass
        if not self._ssm_client:
            try:
                self._ssm_client = self._get_client("ssm")
            except Exception:
                pass
        return AWSComputeDriver(self._ec2_client, self._ssm_client)

    @property
    def network(self) -> AWSNetworkDriver:
        if not self._ec2_client:
            try:
                self._ec2_client = self._get_client("ec2")
            except Exception:
                pass
        return AWSNetworkDriver(self._ec2_client)

    def test_connection(self, credentials: Dict[str, Any]) -> Tuple[bool, str, Dict[str, Any]]:
        """Makes real authenticated AWS STS API call to verify credentials."""
        if boto3 is None:
            return False, "SDK_NOT_INSTALLED", {
                "error": "The 'boto3' Python package is not installed in this backend environment. Please install boto3."
            }
        self.credentials = credentials
        self.region = credentials.get("region") or credentials.get("aws_region") or "ap-south-1"
        try:
            sts = self._get_client("sts")
            identity = sts.get_caller_identity()
            return True, "CONNECTED", {
                "account_id": identity.get("Account"),
                "arn": identity.get("Arn"),
                "user_id": identity.get("UserId"),
                "region": self.region
            }
        except (ClientError, NoCredentialsError) as e:
            code = getattr(e, "response", {}).get("Error", {}).get("Code", "")
            if "InvalidClientTokenId" in str(e) or "SignatureDoesNotMatch" in str(e) or "AuthFailure" in code:
                return False, "INVALID_CREDENTIALS", {"error": "Invalid AWS Access Key or Secret Key."}
            elif "AccessDenied" in code:
                return False, "INSUFFICIENT_PERMISSIONS", {"error": str(e)}
            return False, "INVALID_CREDENTIALS", {"error": str(e)}
        except EndpointConnectionError as e:
            return False, "NETWORK_ERROR", {"error": f"Cannot reach AWS endpoint in region {self.region}: {e}"}
        except Exception as e:
            return False, "INVALID_CREDENTIALS", {"error": str(e)}
