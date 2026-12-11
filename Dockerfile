# The whole site (store + Brew Buddy chat + support tool + results) as one container, for Hugging Face Spaces.
# GROQ_API_KEY is NOT in the image: set it as a secret in the Space's settings. Local use doesn't need Docker.
FROM python:3.11-slim

# Hugging Face runs Spaces as user 1000
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH PYTHONUNBUFFERED=1 HOST=0.0.0.0 PORT=7860
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

COPY --chown=user . .
# Download the embedding model and build the search index now, so the first visitor doesn't wait for it
RUN python -c "from brewbuddy.retrieval import get_index; get_index()"

EXPOSE 7860
CMD ["python", "demo.py"]
