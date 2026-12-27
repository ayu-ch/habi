terraform {
  required_version = ">= 1.9"

  required_providers {
    kind = {
      source  = "tehcyx/kind"
      version = "~> 0.13.0"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 3.3"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
    }
  }

  # State stays in this folder (terraform.tfstate). It holds the API key, so it's gitignored.
  # Production keeps state in a shared, encrypted, locked bucket, for example:
  #   backend "gcs" { bucket = "habi-tf-state", prefix = "k8s" }
}
