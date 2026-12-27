variable "cluster_name" {
  description = "Name of the kind cluster"
  type        = string
  default     = "habi"
}

variable "node_image" {
  description = "Kubernetes version of the node, pinned by digest (kind v0.33's default)"
  type        = string
  default     = "kindest/node:v1.37.0@sha256:a1ed56cfb0e7b93589bdf97c8cd566405a265939e3620fc4f5de89adff580ae5"
}

variable "habi_values" {
  description = "Values file of the habi-llm chart: values-local.yaml (CPU, llama.cpp) or values.yaml (GPU, vLLM)"
  type        = string
  default     = "values-local.yaml"
}
