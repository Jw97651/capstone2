
"use strict";

const SUPABASE_URL = "https://vabwtyhxyyzlhjmmfrlg.supabase.co";
const SUPABASE_KEY = "YOUR_PUBLISHABLE_KEY";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const API_URL = "https://api.themoviedb.org/3";
const IMAGE_URL = "https://image.tmdb.org/t/p/w500";
const STORAGE_KEY = "movievault_tmdb_v1";
const API_KEY_STORAGE = "sb_publishable_Xo5SwvGY5UUEukirRrbk7w_hlUi1Wi-";

const movieGrid = document.getElementById("movieGrid");
const statusMessage = document.getElementById("statusMessage");
const sectionTitle = document.getElementById("sectionTitle");
const resultsCount = document.getElementById("resultsCount");
const movieDialog = document.getElementById("movieDialog");
const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const settingsDialog = document.getElementById("settingsDialog");
const apiKeyForm = document.getElementById("apiKeyForm");
const apiKeyInput = document.getElementById("apiKeyInput");
const apiStatus = document.getElementById("apiStatus");
const loadMoreButton = document.getElementById("loadMoreButton");
const discoverFilters = document.getElementById("discoverFilters");
const disconnectButton = document.getElementById("disconnectButton");

let apiKey = "";
let movies = [];
let genres = {};
let currentView = "discover";
let currentFilter = "popular";
let currentQuery = "";
let selectedMovie = null;
let currentPage = 0;
let totalPages = 1;
let totalResults = 0;
let searchNumber = 0;
let isLoading = false;
let activeRequest = null;

const filterTitles = {
  popular: "Popular Movies",
  top_rated: "Top Rated Movies",
  now_playing: "Now Playing",
  upcoming: "Upcoming Movies"
};

function loadLibrary() {
  try {
    const data = JSON.parse(
      localStorage.getItem(STORAGE_KEY)
    );

    return data && typeof data === "object"
      && !Array.isArray(data)
      ? data
      : {};
  } catch {
    return {};
  }
}

let library = loadLibrary();

function saveLibrary() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(library)
    );
  } catch {
    statusMessage.textContent =
      "Browser storage is unavailable. Changes may not be saved.";
  }
}

function loadApiKey() {
  try {
    return sessionStorage.getItem(API_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

function saveApiKey(key) {
  apiKey = key;

  try {
    sessionStorage.setItem(API_KEY_STORAGE, key);
  } catch {
    apiStatus.textContent =
      "Connected, but browser session storage is unavailable.";
  }
}

function tmdbRequest(endpoint, parameters = {}, key = apiKey) {
  return $.ajax({
    url: `${API_URL}${endpoint}`,
    method: "GET",
    dataType: "json",
    timeout: 15000,
    data: {
      ...parameters,
      api_key: key,
      language: "en-US"
    }
  });
}

function getErrorMessage(error) {
  if (error.status === 401) {
    return "Invalid TMDB API key. Check your key in Settings.";
  }

  if (error.status === 429) {
    return "Too many requests. Please try again shortly.";
  }

  if (error.status === 0) {
    return "Unable to connect to TMDB. Check your internet connection.";
  }

  return "Unable to retrieve movies. Please try again.";
}

function cancelMovieRequest() {
  searchNumber++;

  if (activeRequest) {
    activeRequest.abort();
    activeRequest = null;
  }

  isLoading = false;
  loadMoreButton.disabled = false;
}

async function connectApi(key) {
  const submitButton = apiKeyForm.querySelector(
    'button[type="submit"]'
  );

  apiStatus.textContent = "Connecting to TMDB...";
  submitButton.disabled = true;
  disconnectButton.disabled = true;

  try {
    const data = await tmdbRequest(
      "/genre/movie/list",
      {},
      key
    );

    genres = {};

    for (const genre of data.genres || []) {
      genres[genre.id] = genre.name;
    }

    cancelMovieRequest();
    saveApiKey(key);

    apiKeyInput.value = "";
    apiStatus.textContent = "Successfully connected to TMDB.";

    if (settingsDialog.open) {
      settingsDialog.close();
    }

    currentQuery = "";
    currentFilter = "popular";
    currentPage = 0;
    totalPages = 1;
    totalResults = 0;
    currentView = "discover";
    movies = [];

    updateNavigation();
    await loadMovies();

    return true;

  } catch (error) {
    apiStatus.textContent = getErrorMessage(error);

    if (!apiKey) {
      statusMessage.textContent = getErrorMessage(error);
    }

    return false;

  } finally {
    submitButton.disabled = false;
    disconnectButton.disabled = false;
  }
}

function disconnectApi() {
  cancelMovieRequest();

  apiKey = "";
  movies = [];
  genres = {};
  currentPage = 0;
  totalPages = 1;
  totalResults = 0;
  currentQuery = "";

  try {
    sessionStorage.removeItem(API_KEY_STORAGE);
  } catch {
  }

  apiKeyInput.value = "";
  apiStatus.textContent = "Disconnected from TMDB.";

  renderMovies();

  if (currentView === "discover") {
    statusMessage.textContent =
      "Open Settings and enter your TMDB API key.";
  }
}

function getRecord(movie) {
  return library[movie.id] || {
    ...movie,
    watchlist: false,
    watched: false,
    rating: 0
  };
}

function saveRecord(record) {
  if (!record.watchlist && !record.watched && !record.rating) {
    delete library[record.id];
  } else {
    library[record.id] = record;
  }

  updateStats();
  renderMovies();
  updateMovieDetails();
  saveLibrary();
}

function updateStats() {
  const records = Object.values(library);

  document.getElementById("watchlistCount").textContent =
    records.filter(movie => movie.watchlist).length;

  document.getElementById("watchedCount").textContent =
    records.filter(movie => movie.watched).length;

  document.getElementById("ratedCount").textContent =
    records.filter(movie => movie.rating > 0).length;
}

function normalizeMovie(item) {
  const year = item.release_date
    ? item.release_date.substring(0, 4)
    : "Unknown year";

  const movieGenres = (item.genre_ids || [])
    .map(id => genres[id])
    .filter(Boolean);

  const genre = movieGenres.length
    ? movieGenres.slice(0, 2).join(", ")
    : "Movie";

  return {
    id: String(item.id),
    title: item.title || "Untitled Movie",
    year,
    genre,
    description:
      item.overview ||
      "No description is available for this movie.",
    poster: item.poster_path
      ? `${IMAGE_URL}${item.poster_path}`
      : "",
    tmdbRating: Number(item.vote_average) || 0,
    voteCount: Number(item.vote_count) || 0,
    url: `https://www.themoviedb.org/movie/${item.id}`
  };
}

async function loadMovies(append = false) {
  if (!apiKey) {
    renderMovies();

    statusMessage.textContent =
      "Open Settings and enter your TMDB API key.";

    if (!settingsDialog.open) {
      settingsDialog.showModal();
    }

    return;
  }

  if (append && (
    isLoading ||
    currentPage >= totalPages
  )) {
    return;
  }

  cancelMovieRequest();

  const requestNumber = searchNumber;
  const nextPage = append ? currentPage + 1 : 1;

  isLoading = true;

  if (!append) {
    movies = [];
    currentPage = 0;
    totalResults = 0;
    totalPages = 1;
    movieGrid.replaceChildren();
    resultsCount.textContent = "";
  }

  statusMessage.textContent = append
    ? "Loading more movies..."
    : "Loading movies...";

  loadMoreButton.disabled = true;

  if (!append) {
    loadMoreButton.hidden = true;
  }

  updateNavigation();

  const endpoint = currentQuery
    ? "/search/movie"
    : `/movie/${currentFilter}`;

  const parameters = {
    page: nextPage
  };

  if (currentQuery) {
    parameters.query = currentQuery;
    parameters.include_adult = false;
  }

  try {
    const request = tmdbRequest(endpoint, parameters);
    activeRequest = request;

    const data = await request;

    if (requestNumber !== searchNumber) {
      return;
    }

    const uniqueMovies = new Map();

    if (append) {
      for (const movie of movies) {
        uniqueMovies.set(movie.id, movie);
      }
    }

    for (const item of data.results || []) {
      if (item.id && item.title && !item.adult) {
        const movie = normalizeMovie(item);
        uniqueMovies.set(movie.id, movie);
      }
    }

    movies = [...uniqueMovies.values()];
    currentPage = Number(data.page) || nextPage;
    totalPages = Math.min(Number(data.total_pages) || 1, 500);
    totalResults = Number(data.total_results) || 0;

    statusMessage.textContent = "";
    renderMovies();

  } catch (error) {
    if (requestNumber !== searchNumber) {
      return;
    }

    statusMessage.textContent = getErrorMessage(error);

    if (!append) {
      movieGrid.replaceChildren();
      resultsCount.textContent = "";
    }

  } finally {
    if (requestNumber === searchNumber) {
      activeRequest = null;
      isLoading = false;
      loadMoreButton.disabled = false;

      loadMoreButton.hidden =
        currentView !== "discover" ||
        currentPage === 0 ||
        currentPage >= totalPages;
    }
  }
}

function searchMovies(query) {
  currentQuery = query;
  currentView = "discover";

  updateNavigation();
  loadMovies();
}

function selectFilter(filter) {
  if (!Object.hasOwn(filterTitles, filter)) {
    return;
  }

  currentFilter = filter;
  currentQuery = "";
  currentView = "discover";
  searchInput.value = "";

  updateNavigation();
  loadMovies();
}

function updateNavigation() {
  document.querySelectorAll(".nav-btn[data-view]")
    .forEach(button => {
      const active = button.dataset.view === currentView;

      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

  document.querySelectorAll(".filter-btn")
    .forEach(button => {
      const active =
        !currentQuery &&
        button.dataset.filter === currentFilter;

      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

  discoverFilters.hidden = currentView !== "discover";

  if (currentView === "discover") {
    sectionTitle.textContent = currentQuery
      ? `Search Results for "${currentQuery}"`
      : filterTitles[currentFilter];
  }
}

function changeView(view) {
  cancelMovieRequest();

  currentView = view;
  statusMessage.textContent = "";

  if (view === "discover") {
    currentQuery = "";
    currentFilter = "popular";
    searchInput.value = "";

    updateNavigation();
    loadMovies();

    return;
  }

  updateNavigation();
  renderMovies();
}

function createMovieCard(movie) {
  const record = getRecord(movie);

  const card = document.createElement("button");
  card.type = "button";
  card.className = "movie-card";

  const posterWrap = document.createElement("div");
  posterWrap.className = "poster-wrap";

  const placeholder = document.createElement("span");
  placeholder.className = "poster-placeholder";
  placeholder.textContent = "No poster available";

  posterWrap.appendChild(placeholder);

  if (movie.poster) {
    const poster = document.createElement("img");

    poster.src = movie.poster;
    poster.alt = `${movie.title} poster`;
    poster.loading = "lazy";

    poster.onload = () => {
      placeholder.hidden = true;
    };

    poster.onerror = () => {
      poster.remove();
      placeholder.hidden = false;
    };

    posterWrap.appendChild(poster);
  }

  if (movie.voteCount > 0) {
    const ratingBadge = document.createElement("span");

    ratingBadge.className = "rating-badge";
    ratingBadge.textContent =
      `★ ${movie.tmdbRating.toFixed(1)}`;

    ratingBadge.title = "TMDB community rating out of 10";

    posterWrap.appendChild(ratingBadge);
  }

  if (record.watched || record.watchlist) {
    const badge = document.createElement("span");

    badge.className = "movie-badge";
    badge.textContent = record.watched
      ? "✓ Watched"
      : "★ Watchlist";

    posterWrap.appendChild(badge);
  }

  const body = document.createElement("div");
  body.className = "movie-card-body";

  const title = document.createElement("h3");
  title.textContent = movie.title;

  const meta = document.createElement("p");
  meta.textContent = `${movie.year} • ${movie.genre}`;

  body.append(title, meta);

  if (record.rating > 0) {
    const personalRating = document.createElement("p");

    personalRating.className = "personal-rating";
    personalRating.textContent =
      `My Rating: ${"★".repeat(record.rating)}${"☆".repeat(5 - record.rating)}`;

    body.appendChild(personalRating);
  }

  card.append(posterWrap, body);

  card.addEventListener("click", () => openMovie(movie));

  return card;
}

function renderMovies() {
  movieGrid.replaceChildren();

  let displayedMovies = [];

  if (currentView === "watchlist") {
    sectionTitle.textContent = "My Watchlist";

    displayedMovies = Object.values(library)
      .filter(movie => movie.watchlist);

  } else if (currentView === "watched") {
    sectionTitle.textContent = "Watched Movies";

    displayedMovies = Object.values(library)
      .filter(movie => movie.watched);

  } else {
    sectionTitle.textContent = currentQuery
      ? `Search Results for "${currentQuery}"`
      : filterTitles[currentFilter];

    displayedMovies = movies;
  }

  if (
    currentView === "discover" &&
    totalResults > displayedMovies.length
  ) {
    resultsCount.textContent =
      `Showing ${displayedMovies.length} of ${totalResults.toLocaleString()} movies`;
  } else {
    resultsCount.textContent =
      `${displayedMovies.length} movie${displayedMovies.length === 1 ? "" : "s"}`;
  }

  loadMoreButton.hidden =
    currentView !== "discover" ||
    currentPage === 0 ||
    currentPage >= totalPages;

  if (displayedMovies.length === 0) {
    const empty = document.createElement("p");
    empty.className = "status-message";

    if (currentView === "watchlist") {
      empty.textContent =
        "Your watchlist is empty. Discover movies to add some!";

    } else if (currentView === "watched") {
      empty.textContent =
        "You haven't marked any movies as watched yet.";

    } else if (!apiKey) {
      empty.textContent =
        "Connect to TMDB through Settings to discover movies.";

    } else if (isLoading) {
      return;

    } else {
      empty.textContent =
        "No movies found. Try searching for another title.";
    }

    movieGrid.appendChild(empty);
    return;
  }

  for (const movie of displayedMovies) {
    movieGrid.appendChild(createMovieCard(movie));
  }
}

function openMovie(movie) {
  selectedMovie = movie;

  document.getElementById("detailTitle").textContent =
    movie.title;

  document.getElementById("detailMeta").textContent =
    `${movie.year} • ${movie.genre}`;

  document.getElementById("detailRating").textContent =
    movie.voteCount > 0
      ? `★ ${movie.tmdbRating.toFixed(1)}/10 TMDB Rating (${movie.voteCount.toLocaleString()} votes)`
      : "Not yet rated on TMDB";

  document.getElementById("detailDescription").textContent =
    movie.description;

  const poster = document.getElementById("detailPoster");

  poster.alt = `${movie.title} poster`;
  poster.hidden = !movie.poster;

  poster.onerror = () => {
    poster.hidden = true;
  };

  if (movie.poster) {
    poster.src = movie.poster;
  } else {
    poster.removeAttribute("src");
  }

  const link = document.getElementById("detailLink");

  link.href = movie.url || "#";
  link.hidden = !movie.url;

  updateMovieDetails();

  if (!movieDialog.open) {
    movieDialog.showModal();
  }
}

function updateMovieDetails() {
  if (!selectedMovie) {
    return;
  }

  const record = getRecord(selectedMovie);

  document.getElementById("watchlistButton").textContent =
    record.watchlist
      ? "✓ Remove from Watchlist"
      : "+ Add to Watchlist";

  document.getElementById("watchedButton").textContent =
    record.watched
      ? "✓ Mark as Unwatched"
      : "Mark as Watched";

  document.getElementById("ratingInput").value =
    String(record.rating || 0);
}

document.getElementById("watchlistButton")
  .addEventListener("click", () => {
    if (!selectedMovie) {
      return;
    }

    const record = getRecord(selectedMovie);

    record.watchlist = !record.watchlist;

    if (record.watchlist) {
      record.watched = false;
      record.rating = 0;
    }

    saveRecord(record);
  });

document.getElementById("watchedButton")
  .addEventListener("click", () => {
    if (!selectedMovie) {
      return;
    }

    const record = getRecord(selectedMovie);

    record.watched = !record.watched;

    if (record.watched) {
      record.watchlist = false;
    } else {
      record.rating = 0;
    }

    saveRecord(record);
  });

document.getElementById("ratingInput")
  .addEventListener("change", event => {
    if (!selectedMovie) {
      return;
    }

    const record = getRecord(selectedMovie);

    record.rating = Number(event.target.value);

    if (record.rating > 0) {
      record.watched = true;
      record.watchlist = false;
    }

    saveRecord(record);
  });

document.getElementById("closeDialog")
  .addEventListener("click", () => {
    movieDialog.close();
  });

movieDialog.addEventListener("click", event => {
  if (event.target === movieDialog) {
    movieDialog.close();
  }
});

movieDialog.addEventListener("close", () => {
  selectedMovie = null;
});

document.getElementById("settingsButton")
  .addEventListener("click", () => {
    apiStatus.textContent = apiKey
      ? "Currently connected to TMDB."
      : "Not connected to TMDB.";

    apiKeyInput.value = "";
    settingsDialog.showModal();
  });

document.getElementById("closeSettings")
  .addEventListener("click", () => {
    settingsDialog.close();
  });

settingsDialog.addEventListener("click", event => {
  if (event.target === settingsDialog) {
    settingsDialog.close();
  }
});

apiKeyForm.addEventListener("submit", event => {
  event.preventDefault();

  const key = apiKeyInput.value.trim();

  if (key) {
    connectApi(key);
  }
});

disconnectButton.addEventListener("click", disconnectApi);

searchForm.addEventListener("submit", event => {
  event.preventDefault();

  const query = searchInput.value.trim();

  if (query) {
    searchMovies(query);
  }
});

document.querySelectorAll(".nav-btn[data-view]")
  .forEach(button => {
    button.addEventListener("click", () => {
      changeView(button.dataset.view);
    });
  });

document.querySelectorAll(".filter-btn")
  .forEach(button => {
    button.addEventListener("click", () => {
      selectFilter(button.dataset.filter);
    });
  });

loadMoreButton.addEventListener("click", () => {
  loadMovies(true);
});

async function initialize() {
  updateStats();
  updateNavigation();

  const savedKey = loadApiKey();

  if (savedKey) {
    const connected = await connectApi(savedKey);

    if (!connected) {
      renderMovies();
      settingsDialog.showModal();
    }
  } else {
    renderMovies();
    settingsDialog.showModal();
  }
}

initialize();
