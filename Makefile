.PHONY: install dev test test-e2e lint build seed migrate

install:
	npm install

dev:
	npm run dev

test:
	npm test

test-e2e:
	npm run test:e2e

lint:
	npm run lint

build:
	npm run build

seed:
	npm run seed

migrate:
	npm run db:migrate
