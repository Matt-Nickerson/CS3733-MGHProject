from sentence_transformers import SentenceTransformer
import torch

print("CUDA available:", torch.cuda.is_available())

model = SentenceTransformer('BAAI/bge-small-en-v1.5', device='cuda' if torch.cuda.is_available() else 'cpu')
print("Model loaded on device:", model.device)
print("Embedding shape:", model.encode("Test sentence").shape)