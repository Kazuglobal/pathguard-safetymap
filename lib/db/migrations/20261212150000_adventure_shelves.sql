CREATE TABLE adventure_shelves (
  user_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  books TEXT NOT NULL,
  CONSTRAINT adventure_books_valid CHECK(json_valid(books) AND json_type(books) = 'array' AND json_array_length(books) <= 6)
);
