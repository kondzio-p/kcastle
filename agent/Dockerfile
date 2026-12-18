# Agent KCastle: Python ze standardowej biblioteki + journalctl + iptables.
# Ta sama wersja Ubuntu co na hoście czyta jego dziennik systemd bez niespodzianek.
FROM ubuntu:25.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 systemd iptables ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY agent.py /agent.py
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
CMD ["python3", "/agent.py"]
