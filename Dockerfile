FROM public.ecr.aws/docker/library/node:20-alpine AS frontend

WORKDIR /build/frontend
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM public.ecr.aws/docker/library/python:3.11-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py campus.py campus.json ./
COPY --from=frontend /build/frontend/dist ./frontend/dist

EXPOSE 4173
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "4173", "--access-log"]
