PYTHON ?= python
PIP ?= $(PYTHON) -m pip
NPM ?= npm

.PHONY: setup deps data train verify-models evaluate calibrate test backend frontend build

setup: deps data train verify-models
	@echo "CardioInspection setup complete. Run 'make test', 'make backend', or 'make frontend'."

deps:
	$(PIP) install -r requirements.txt
	cd frontend && $(NPM) install

data:
	$(PYTHON) scripts/setup_data.py

train:
	$(PYTHON) -m ml.train

verify-models:
	$(PYTHON) -c "from pathlib import Path; req = ['metadata.json'] + [f'{t}_{k}.joblib' for t in ('Cath','LAD','LCX','RCA') for k in ('pipeline','explainer')]; missing = [r for r in req if not (Path('models')/r).is_file()]; assert not missing, f'Missing artifacts: {missing}'; print('Verified all', len(req), 'model artifacts in models/')"

evaluate:
	$(PYTHON) -m ml.evaluate --target Cath
	$(PYTHON) -m ml.evaluate --target LAD
	$(PYTHON) -m ml.evaluate --target LCX
	$(PYTHON) -m ml.evaluate --target RCA

calibrate:
	$(PYTHON) -m ml.calibration --target Cath
	$(PYTHON) -m ml.calibration --target LAD
	$(PYTHON) -m ml.calibration --target LCX
	$(PYTHON) -m ml.calibration --target RCA

test:
	$(PYTHON) -m pytest -v

build:
	cd frontend && npx tsc --noEmit && $(NPM) run build

backend:
	$(PYTHON) -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

frontend:
	cd frontend && $(NPM) run dev
