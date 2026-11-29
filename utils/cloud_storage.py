"""Orriphael — Cloud storage abstraction.

Provides a unified interface for local filesystem, S3, or other backends.
Default: local filesystem. Optional: S3 if configured via environment.
"""
import os
import shutil
from pathlib import Path


class StorageBackend:
    """Base class — abstract interface."""
    def save(self, path, data): raise NotImplementedError
    def load(self, path): raise NotImplementedError
    def delete(self, path): raise NotImplementedError
    def exists(self, path): raise NotImplementedError
    def list_dir(self, prefix=''): raise NotImplementedError
    def get_url(self, path): raise NotImplementedError


class LocalStorage(StorageBackend):
    """Filesystem storage backend (default)."""

    def __init__(self, base_dir):
        self.base_dir = Path(base_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _abs(self, path):
        p = (self.base_dir / path).resolve()
        # Prevent directory traversal
        if not str(p).startswith(str(self.base_dir)):
            raise ValueError('Path outside base directory')
        return p

    def save(self, path, data):
        p = self._abs(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(data, (bytes, bytearray)):
            with open(p, 'wb') as f:
                f.write(data)
        else:
            # file-like object or path
            if hasattr(data, 'read'):
                with open(p, 'wb') as f:
                    shutil.copyfileobj(data, f)
            else:
                shutil.copy(data, p)
        return str(p)

    def load(self, path):
        p = self._abs(path)
        if not p.exists():
            return None
        with open(p, 'rb') as f:
            return f.read()

    def delete(self, path):
        p = self._abs(path)
        if p.exists():
            if p.is_file():
                p.unlink()
            else:
                shutil.rmtree(p)
            return True
        return False

    def exists(self, path):
        return self._abs(path).exists()

    def list_dir(self, prefix=''):
        p = self._abs(prefix) if prefix else self.base_dir
        if not p.exists() or not p.is_dir():
            return []
        return [str(f.relative_to(self.base_dir)) for f in p.iterdir()]

    def get_url(self, path):
        return f'/static/{path}'


class S3Storage(StorageBackend):
    """AWS S3 backend (activated when S3_BUCKET + credentials are set)."""

    def __init__(self, bucket, region=None, prefix='orriphael/'):
        try:
            import boto3
        except ImportError:
            raise RuntimeError('boto3 not installed — run: pip install boto3')
        self.bucket = bucket
        self.prefix = prefix
        self.client = boto3.client('s3', region_name=region or 'us-east-1')

    def _key(self, path):
        return self.prefix + path.lstrip('/')

    def save(self, path, data):
        if hasattr(data, 'read'):
            data = data.read()
        self.client.put_object(Bucket=self.bucket, Key=self._key(path), Body=data)
        return f's3://{self.bucket}/{self._key(path)}'

    def load(self, path):
        try:
            resp = self.client.get_object(Bucket=self.bucket, Key=self._key(path))
            return resp['Body'].read()
        except Exception:
            return None

    def delete(self, path):
        try:
            self.client.delete_object(Bucket=self.bucket, Key=self._key(path))
            return True
        except Exception:
            return False

    def exists(self, path):
        try:
            self.client.head_object(Bucket=self.bucket, Key=self._key(path))
            return True
        except Exception:
            return False

    def list_dir(self, prefix=''):
        full_prefix = self._key(prefix)
        try:
            resp = self.client.list_objects_v2(Bucket=self.bucket, Prefix=full_prefix)
            return [obj['Key'].replace(self.prefix, '', 1) for obj in resp.get('Contents', [])]
        except Exception:
            return []

    def get_url(self, path):
        return f'https://{self.bucket}.s3.amazonaws.com/{self._key(path)}'


# ============================================================
# FACTORY
# ============================================================
def get_storage(static_folder):
    """Return the appropriate storage backend based on env config."""
    bucket = os.environ.get('S3_BUCKET')
    if bucket:
        try:
            region = os.environ.get('S3_REGION', 'us-east-1')
            return S3Storage(bucket, region=region)
        except Exception as e:
            print(f'[Storage] S3 failed ({e}), falling back to local')
    return LocalStorage(static_folder)
