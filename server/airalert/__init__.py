"""AirAlert P46: Air Pollution–Weather Coupled Forecasting System."""
import warnings

# macOS system Python ships LibreSSL; urllib3 warns about it but works fine.
warnings.filterwarnings("ignore", message=".*OpenSSL.*")

__version__ = "1.0.0"
