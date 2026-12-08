ALTER TABLE companies ADD COLUMN description TEXT;
ALTER TABLE companies ADD COLUMN approved INTEGER CHECK (approved IN (0, 1));
