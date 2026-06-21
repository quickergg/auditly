import torch
import torch.nn as nn


class BubbleCNN(nn.Module):
    """
    Lightweight binary classifier for 36×36 grayscale bubble ROIs.

    Input:  (batch, 1, 36, 36) — grayscale normalized to [0, 1]
    Output: (batch, 1)         — raw logit; sigmoid → P(filled)

    ~26 K parameters. BatchNorm regularizes; AdaptiveAvgPool avoids
    flatten sensitivity to input size.
    """

    def __init__(self) -> None:
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 16, kernel_size=3, padding=1),
            nn.BatchNorm2d(16),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2),                      # → (16, 18, 18)
            nn.Conv2d(16, 32, kernel_size=3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2),                      # → (32, 9, 9)
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d(1),              # → (64, 1, 1)
        )
        self.classifier = nn.Linear(64, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.classifier(self.features(x).flatten(1))
