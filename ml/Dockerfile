FROM python:3.12-slim
WORKDIR /app
COPY requirements-lock.txt .
RUN pip install --no-cache-dir -r requirements-lock.txt
COPY ml ml
CMD ["python","-m","uvicorn","ml.main:app","--host","0.0.0.0"]