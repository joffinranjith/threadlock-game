/**
 * THREADLOCK puzzle bank.
 *
 * Every board is exactly five semantic clusters of five concepts, which yields a
 * 5x5 grid of crisp 1-2 word labels. `shared/cipherEngine.ts` interleaves the
 * clusters with a per-board deterministic shuffle so that adjacent tiles are
 * rarely from the same cluster — that is what makes cluster resonance a real
 * deduction signal instead of a giveaway.
 */

export interface PuzzleCluster {
  /** Short semantic cluster tag, e.g. "Propulsion". */
  readonly tag: string;
  /** Exactly five crisp concepts. */
  readonly words: readonly string[];
}

export interface PuzzleBoard {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  /** Accent colour used by the board header chip. */
  readonly theme: string;
  /** Stable per-board seed for label placement. */
  readonly seed: number;
  readonly clusters: readonly PuzzleCluster[];
}

export const PUZZLE_BANK: readonly PuzzleBoard[] = [
  {
    id: 'orbital-mechanics',
    title: 'Orbital Mechanics',
    subtitle: 'Telemetry from a dead relay station',
    theme: '#38BDF8',
    seed: 1101,
    clusters: [
      { tag: 'Propulsion', words: ['Thrust', 'Delta-V', 'Retro Burn', 'Nozzle', 'Specific Impulse'] },
      { tag: 'Orbit Geometry', words: ['Apoapsis', 'Periapsis', 'Inclination', 'Eccentricity', 'Ascending Node'] },
      { tag: 'Attitude', words: ['Gyroscope', 'Reaction Wheel', 'Gimbal', 'Star Tracker', 'Momentum'] },
      { tag: 'Payload', words: ['Fairing', 'Satellite', 'CubeSat', 'Adapter Ring', 'Cargo Bay'] },
      { tag: 'Ground Segment', words: ['Telemetry', 'Uplink', 'Downlink', 'Range Safety', 'Tracking'] },
    ],
  },
  {
    id: 'culinary-alchemy',
    title: 'Culinary Alchemy',
    subtitle: 'A kitchen where sauces behave like chemistry',
    theme: '#FB923C',
    seed: 2202,
    clusters: [
      { tag: 'Emulsions', words: ['Aioli', 'Hollandaise', 'Vinaigrette', 'Mayonnaise', 'Beurre Blanc'] },
      { tag: 'Heat', words: ['Sear', 'Blanch', 'Poach', 'Broil', 'Caramelize'] },
      { tag: 'Fermentation', words: ['Miso', 'Kimchi', 'Koji', 'Sourdough', 'Kombucha'] },
      { tag: 'Spice Rack', words: ['Saffron', 'Sumac', 'Za\u2019atar', 'Cardamom', 'Fenugreek'] },
      { tag: 'Plating', words: ['Quenelle', 'Tuile', 'Gastrique', 'Microgreen', 'Reduction'] },
    ],
  },
  {
    id: 'retro-hardware',
    title: 'Retro Hardware',
    subtitle: 'A basement full of beige machines',
    theme: '#A78BFA',
    seed: 3303,
    clusters: [
      { tag: 'Storage', words: ['Floppy', 'Zip Disk', 'Tape Drive', 'Cartridge', 'Bernoulli Box'] },
      { tag: 'Input', words: ['Trackball', 'Joystick', 'DIN Plug', 'Thumbwheel', 'Light Pen'] },
      { tag: 'Display', words: ['CRT', 'Phosphor', 'Scanline', 'VGA', 'Composite'] },
      { tag: 'Sound', words: ['Sound Blaster', 'MIDI', 'AdLib', 'Beeper', 'Tracker'] },
      { tag: 'Silicon', words: ['Z80', '6502', '68000', 'FPU', 'Co-Processor'] },
    ],
  },
  {
    id: 'deep-ocean',
    title: 'Deep Ocean',
    subtitle: 'Pressure, darkness, and living light',
    theme: '#22D3EE',
    seed: 4404,
    clusters: [
      { tag: 'Zones', words: ['Abyssal', 'Bathyal', 'Hadal', 'Pelagic', 'Benthic'] },
      { tag: 'Creatures', words: ['Anglerfish', 'Vampire Squid', 'Gulper Eel', 'Dumbo Octopus', 'Xenophyophore'] },
      { tag: 'Geology', words: ['Black Smoker', 'Abyssal Plain', 'Trench', 'Seamount', 'Methane Seep'] },
      { tag: 'Equipment', words: ['Bathyscaphe', 'ROV', 'Sonar', 'Hydrophone', 'Pressure Hull'] },
      { tag: 'Phenomena', words: ['Bioluminescence', 'Upwelling', 'Thermocline', 'Halo Cline', 'Brinicle'] },
    ],
  },
  {
    id: 'cybernetics',
    title: 'Cybernetics',
    subtitle: 'Wetware, servos, and consent',
    theme: '#F472B6',
    seed: 5505,
    clusters: [
      { tag: 'Interfaces', words: ['Neural Lace', 'Cortical Port', 'Optic Implant', 'Haptic Array', 'Cranial Jack'] },
      { tag: 'Augments', words: ['Prosthetic', 'Servo Arm', 'Dermal Mesh', 'Cochlear', 'Retinal'] },
      { tag: 'Signals', words: ['Spike Train', 'EMG', 'Latency', 'Bandwidth', 'Noise Floor'] },
      { tag: 'Protocols', words: ['Handshake', 'Encrypt', 'Resync', 'Override', 'Fallback'] },
      { tag: 'Ethics', words: ['Consent', 'Ghost', 'Firewall', 'Kill Switch', 'Audit Log'] },
    ],
  },
  {
    id: 'world-cinema',
    title: 'World Cinema',
    subtitle: 'Light, cut, and everything in between',
    theme: '#E879F9',
    seed: 6606,
    clusters: [
      { tag: 'Movements', words: ['Neorealism', 'Nouvelle Vague', 'Dogme 95', 'New Wave', 'Expressionism'] },
      { tag: 'Craft', words: ['Montage', 'Mise-en-Scène', 'Dutch Angle', 'Match Cut', 'Long Take'] },
      { tag: 'Sound', words: ['Foley', 'Score', 'Diegetic', 'Voiceover', 'Silence'] },
      { tag: 'Icons', words: ['Kurosawa', 'Godard', 'Fellini', 'Wong Kar-wai', 'Varda'] },
      { tag: 'Formats', words: ['35mm', 'Anamorphic', 'Technicolor', 'Silent Reel', 'Widescreen'] },
    ],
  },
  {
    id: 'nordic-noir',
    title: 'Nordic Noir',
    subtitle: 'A cold case in a colder harbour',
    theme: '#60A5FA',
    seed: 7707,
    clusters: [
      { tag: 'Mood', words: ['Bleak', 'Fog', 'Frost', 'Silence', 'Dread'] },
      { tag: 'Places', words: ['Fjord', 'Precinct', 'Cabin', 'Harbour', 'Tunnel'] },
      { tag: 'Tropes', words: ['Detective', 'Informant', 'Alibi', 'Confession', 'Cold Case'] },
      { tag: 'Weather', words: ['Sleet', 'Gale', 'Whiteout', 'Thaw', 'Overcast'] },
      { tag: 'Objects', words: ['Parka', 'Thermos', 'Case File', 'Flashlight', 'Ledger'] },
    ],
  },
  {
    id: 'jazz-age',
    title: 'Jazz Age',
    subtitle: 'Smoke, brass, and a locked back room',
    theme: '#FCD34D',
    seed: 8808,
    clusters: [
      { tag: 'Venues', words: ['Speakeasy', 'Ballroom', 'Cabaret', 'Jazz Club', 'Lounge'] },
      { tag: 'Instruments', words: ['Cornet', 'Clarinet', 'Upright Bass', 'Banjo', 'Hi-Hat'] },
      { tag: 'Dance', words: ['Charleston', 'Foxtrot', 'Shimmy', 'Lindy Hop', 'Waltz'] },
      { tag: 'Fashion', words: ['Fedora', 'Flapper', 'Spats', 'Tuxedo', 'Pearls'] },
      { tag: 'Slang', words: ['Bee’s Knees', 'Ritzy', 'Dapper', 'Gig', 'Racket'] },
    ],
  },
  {
    id: 'desert-caravans',
    title: 'Desert Caravans',
    subtitle: 'Trade routes under a hostile moon',
    theme: '#FBBF24',
    seed: 9909,
    clusters: [
      { tag: 'Terrain', words: ['Dune', 'Erg', 'Oasis', 'Wadi', 'Mesa'] },
      { tag: 'Cargo', words: ['Saffron', 'Frankincense', 'Indigo', 'Salt Block', 'Dates'] },
      { tag: 'Beasts', words: ['Camel', 'Dromedary', 'Pack Mule', 'Falcon', 'Scorpion'] },
      { tag: 'Navigation', words: ['Astrolabe', 'Polaris', 'Sextant', 'Compass', 'Landmark'] },
      { tag: 'Night', words: ['Campfire', 'Tapestry', 'Mint Tea', 'Star Chart', 'Lute'] },
    ],
  },
  {
    id: 'neon-tokyo',
    title: 'Neon Tokyo',
    subtitle: 'Rain, signage, and a midnight train',
    theme: '#F0ABFC',
    seed: 1010,
    clusters: [
      { tag: 'Districts', words: ['Shibuya', 'Shinjuku', 'Akihabara', 'Roppongi', 'Nakameguro'] },
      { tag: 'Signage', words: ['Kanji', 'Neon Tube', 'Billboard', 'Marquee', 'Vending Wall'] },
      { tag: 'Transit', words: ['Yamanote', 'Shinkansen', 'Platform', 'Turnstile', 'Taxi Rank'] },
      { tag: 'Food', words: ['Ramen', 'Izakaya', 'Yakitori', 'Konbini', 'Sushi Counter'] },
      { tag: 'Play', words: ['Pachinko', 'Karaoke', 'Robot Café', 'Arcade', 'Capsule Hotel'] },
    ],
  },
  {
    id: 'microbiology',
    title: 'Microbiology',
    subtitle: 'A colony with opinions',
    theme: '#4ADE80',
    seed: 1212,
    clusters: [
      { tag: 'Kingdoms', words: ['Bacteria', 'Archaea', 'Protist', 'Fungus', 'Virus'] },
      { tag: 'Structures', words: ['Flagellum', 'Ribosome', 'Plasmid', 'Capsid', 'Pili'] },
      { tag: 'Processes', words: ['Mitosis', 'Fermentation', 'Quorum', 'Transformation', 'Symbiosis'] },
      { tag: 'Lab Tools', words: ['Petri Dish', 'Microscope', 'Centrifuge', 'Autoclave', 'Assay'] },
      { tag: 'Extremes', words: ['Thermophile', 'Halophile', 'Acidophile', 'Psychrophile', 'Endospore'] },
    ],
  },
  {
    id: 'renaissance-art',
    title: 'Renaissance Art',
    subtitle: 'A fresco hiding a patron’s secret',
    theme: '#FDBA74',
    seed: 1313,
    clusters: [
      { tag: 'Technique', words: ['Sfumato', 'Chiaroscuro', 'Fresco', 'Glaze', 'Perspective'] },
      { tag: 'Patrons', words: ['Medici', 'Papacy', 'Guild', 'Sforza', 'Doge'] },
      { tag: 'Media', words: ['Tempera', 'Marble', 'Panel', 'Tapestry', 'Etching'] },
      { tag: 'Masters', words: ['Michelangelo', 'Titian', 'Raphael', 'Botticelli', 'Dürer'] },
      { tag: 'Motifs', words: ['Cherub', 'Laurel', 'Drapery', 'Oculus', 'Cartouche'] },
    ],
  },
  {
    id: 'alpine-ascent',
    title: 'Alpine Ascent',
    subtitle: 'One rope, one weather window',
    theme: '#93C5FD',
    seed: 1414,
    clusters: [
      { tag: 'Gear', words: ['Crampon', 'Ice Axe', 'Rope Team', 'Harness', 'Piton'] },
      { tag: 'Terrain', words: ['Col', 'Ridge', 'Couloir', 'Scree', 'Cornice'] },
      { tag: 'Weather', words: ['Whiteout', 'Wind Slab', 'Rime', 'Squall', 'Thaw'] },
      { tag: 'Camps', words: ['Base Camp', 'Bivouac', 'Hut', 'High Camp', 'Cache'] },
      { tag: 'Hazards', words: ['Crevasse', 'Rockfall', 'Avalanche', 'Altitude', 'Exposure'] },
    ],
  },
  {
    id: 'stock-market',
    title: 'Stock Market',
    subtitle: 'A trading floor on the wrong side of the bell',
    theme: '#34D399',
    seed: 1515,
    clusters: [
      { tag: 'Instruments', words: ['Equity', 'Bond', 'Option', 'Futures', 'Swap'] },
      { tag: 'Signals', words: ['Yield', 'Spread', 'Volume', 'Momentum', 'Volatility'] },
      { tag: 'Players', words: ['Trader', 'Broker', 'Quant', 'Market Maker', 'Regulator'] },
      { tag: 'Events', words: ['Earnings', 'IPO', 'Stock Split', 'Delisting', 'Merger'] },
      { tag: 'Moods', words: ['Bull Run', 'Bear Trap', 'Panic', 'Euphoria', 'Correction'] },
    ],
  },
  {
    id: 'formula-circuit',
    title: 'Formula Circuit',
    subtitle: 'Ten laps, one impossible undercut',
    theme: '#F87171',
    seed: 1616,
    clusters: [
      { tag: 'Tracks', words: ['Monaco', 'Monza', 'Spa', 'Suzuka', 'Silverstone'] },
      { tag: 'Aero', words: ['Diffuser', 'DRS', 'Winglet', 'Floor', 'Halo'] },
      { tag: 'Tyres', words: ['Slick', 'Intermediate', 'Wet Tyre', 'Compound', 'Degradation'] },
      { tag: 'Strategy', words: ['Pit Stop', 'Undercut', 'Overcut', 'Grid Slot', 'Slipstream'] },
      { tag: 'Cockpit', words: ['Telemetry', 'Steering Wheel', 'Pedal Box', 'Headrest', 'Team Radio'] },
    ],
  },
  {
    id: 'coffee-ritual',
    title: 'Coffee Ritual',
    subtitle: 'A roastery at 5:40 in the morning',
    theme: '#D97706',
    seed: 1717,
    clusters: [
      { tag: 'Brew', words: ['Espresso', 'Pour Over', 'French Press', 'Cold Brew', 'Moka Pot'] },
      { tag: 'Origins', words: ['Yirgacheffe', 'Huila', 'Sumatra', 'Antigua', 'Kona'] },
      { tag: 'Notes', words: ['Citrus', 'Cocoa', 'Jasmine', 'Molasses', 'Stone Fruit'] },
      { tag: 'Craft', words: ['Grinder', 'Tamp', 'Bloom', 'Extraction', 'Ratio'] },
      { tag: 'Ritual', words: ['Cupping', 'Roast Curve', 'Crema', 'Latte Art', 'Gooseneck Kettle'] },
    ],
  },
  {
    id: 'ancient-egypt',
    title: 'Ancient Egypt',
    subtitle: 'A tomb with one door too many',
    theme: '#EAB308',
    seed: 1818,
    clusters: [
      { tag: 'Monuments', words: ['Pyramid', 'Sphinx', 'Obelisk', 'Temple', 'Mastaba'] },
      { tag: 'Deities', words: ['Ra', 'Anubis', 'Isis', 'Osiris', 'Horus'] },
      { tag: 'Afterlife', words: ['Canopic Jar', 'Sarcophagus', 'Book of the Dead', 'Ka', 'Scarab'] },
      { tag: 'Scripts', words: ['Hieroglyph', 'Papyrus', 'Cartouche', 'Demotic', 'Stele'] },
      { tag: 'Nile', words: ['Delta', 'Cataract', 'Inundation', 'Reed Boat', 'Barge'] },
    ],
  },
  {
    id: 'arctic-expedition',
    title: 'Arctic Expedition',
    subtitle: 'A drift camp losing power',
    theme: '#BAE6FD',
    seed: 1919,
    clusters: [
      { tag: 'Ice', words: ['Floe', 'Lead', 'Pressure Ridge', 'Polynya', 'Fast Ice'] },
      { tag: 'Wildlife', words: ['Narwhal', 'Musk Ox', 'Ptarmigan', 'Walrus', 'Polar Bear'] },
      { tag: 'Survival', words: ['Parka', 'Sled', 'Dog Team', 'Pemmican', 'Snow Shelter'] },
      { tag: 'Science', words: ['Core Sample', 'Buoy', 'Ice Camp', 'Aurora', 'Drift Station'] },
      { tag: 'Ships', words: ['Icebreaker', 'Fram', 'Hull Plate', 'Wheelhouse', 'Anchor'] },
    ],
  },
  {
    id: 'vinyl-culture',
    title: 'Vinyl Culture',
    subtitle: 'A crate digger’s final haul',
    theme: '#C084FC',
    seed: 2020,
    clusters: [
      { tag: 'Pressing', words: ['Master Cut', 'Lacquer', 'Stamper', 'Vinyl', 'Sleeve'] },
      { tag: 'Gear', words: ['Turntable', 'Tonearm', 'Cartridge', 'Stylus', 'Preamp'] },
      { tag: 'Genres', words: ['Soul', 'Dub', 'Krautrock', 'Bebop', 'Shoegaze'] },
      { tag: 'Digging', words: ['Crate', 'B-Side', 'Rarity', 'Reissue', 'Bootleg'] },
      { tag: 'Ritual', words: ['Needle Drop', 'Side A', 'Gatefold', 'Liner Notes', 'Surface Noise'] },
    ],
  },
  {
    id: 'video-game-lore',
    title: 'Video Game Lore',
    subtitle: 'A save file with a missing boss',
    theme: '#818CF8',
    seed: 2121,
    clusters: [
      { tag: 'Classes', words: ['Rogue', 'Paladin', 'Summoner', 'Ranger', 'Bard'] },
      { tag: 'Mechanics', words: ['Cooldown', 'Hitbox', 'Aggro', 'Loot Table', 'Save Point'] },
      { tag: 'Worlds', words: ['Dungeon', 'Overworld', 'Hub World', 'Arena', 'The Void'] },
      { tag: 'Items', words: ['Phoenix Down', 'Elixir', 'Keycard', 'Artifact', 'Relic'] },
      { tag: 'Bosses', words: ['Final Boss', 'Mini Boss', 'Phase Two', 'Enrage', 'Telegraph'] },
    ],
  },
  {
    id: 'martial-arts',
    title: 'Martial Arts',
    subtitle: 'One mat, two hundred years of footwork',
    theme: '#FCA5A5',
    seed: 2222,
    clusters: [
      { tag: 'Stances', words: ['Horse Stance', 'Guard', 'Bow', 'Cat Stance', 'Root'] },
      { tag: 'Strikes', words: ['Jab', 'Roundhouse', 'Elbow', 'Sweep', 'Palm Strike'] },
      { tag: 'Grappling', words: ['Throw', 'Joint Lock', 'Choke', 'Takedown', 'Grip'] },
      { tag: 'Dojo', words: ['Tatami', 'Gi', 'Belt', 'Sensei', 'Bow In'] },
      { tag: 'Principles', words: ['Centerline', 'Timing', 'Balance', 'Breath', 'Distance'] },
    ],
  },
  {
    id: 'weather-systems',
    title: 'Weather Systems',
    subtitle: 'A forecast that refuses to settle',
    theme: '#7DD3FC',
    seed: 2323,
    clusters: [
      { tag: 'Clouds', words: ['Cumulonimbus', 'Cirrus', 'Stratus', 'Lenticular', 'Mammatus'] },
      { tag: 'Fronts', words: ['Cold Front', 'Warm Front', 'Occluded', 'Stationary', 'Squall Line'] },
      { tag: 'Phenomena', words: ['Hail', 'Derecho', 'Downburst', 'Microburst', 'Fog Bank'] },
      { tag: 'Tools', words: ['Barometer', 'Radar', 'Radiosonde', 'Anemometer', 'Model Run'] },
      { tag: 'Extremes', words: ['Hurricane', 'Tornado', 'Blizzard', 'Heat Dome', 'Monsoon'] },
    ],
  },
  {
    id: 'space-opera',
    title: 'Space Opera',
    subtitle: 'A dreadnought with a broken hyperlane',
    theme: '#A5B4FC',
    seed: 2424,
    clusters: [
      { tag: 'Ships', words: ['Cruiser', 'Frigate', 'Dreadnought', 'Corvette', 'Carrier'] },
      { tag: 'Factions', words: ['Empire', 'Rebellion', 'Syndicate', 'Federation', 'Cartel'] },
      { tag: 'Tech', words: ['Warp Drive', 'Shield', 'Tractor Beam', 'Hyperlane', 'Reactor'] },
      { tag: 'Crew', words: ['Captain', 'Navigator', 'Engineer', 'Medic', 'Ensign'] },
      { tag: 'Tropes', words: ['Laser Sword', 'Cantina', 'Space Battle', 'Distress Call', 'Ancient Probe'] },
    ],
  },
  {
    id: 'street-food',
    title: 'Street Food',
    subtitle: 'Six burners, one queue around the block',
    theme: '#FDBA74',
    seed: 2525,
    clusters: [
      { tag: 'Skewers', words: ['Yakitori', 'Satay', 'Shashlik', 'Anticucho', 'Chuanr'] },
      { tag: 'Wraps', words: ['Taco', 'Shawarma', 'Arepa', 'Dosa', 'Bao'] },
      { tag: 'Fried', words: ['Tempura', 'Pakora', 'Churro', 'Samosa', 'Croquette'] },
      { tag: 'Noodles', words: ['Pad Thai', 'Pho', 'Laksa', 'Dan Dan', 'Bun Cha'] },
      { tag: 'Sauces', words: ['Chimichurri', 'Sriracha', 'Tahini', 'Gochujang', 'Mojo'] },
    ],
  },
  {
    id: 'chess-openings',
    title: 'Chess Openings',
    subtitle: 'A middlegame that smells like a trap',
    theme: '#E5E7EB',
    seed: 2626,
    clusters: [
      { tag: 'Openings', words: ['Sicilian', 'Ruy Lopez', 'King’s Indian', 'Caro-Kann', 'London System'] },
      { tag: 'Tactics', words: ['Fork', 'Pin', 'Skewer', 'Discovered Attack', 'Zwischenzug'] },
      { tag: 'Endgames', words: ['Lucena', 'Philidor', 'Opposition', 'Zugzwang', 'Fortress'] },
      { tag: 'Pieces', words: ['Bishop Pair', 'Rook', 'Knight Outpost', 'Queen', 'Pawn Chain'] },
      { tag: 'Vocabulary', words: ['Tempo', 'Gambit', 'Fianchetto', 'En Passant', 'Castling'] },
    ],
  },
  {
    id: 'tattoo-parlor',
    title: 'Tattoo Parlour',
    subtitle: 'A flash sheet with one design missing',
    theme: '#FB7185',
    seed: 2727,
    clusters: [
      { tag: 'Styles', words: ['Irezumi', 'American Traditional', 'Blackwork', 'Dotwork', 'Neo-Traditional'] },
      { tag: 'Tools', words: ['Coil Machine', 'Rotary', 'Cartridge', 'Stencil', 'Ink Cap'] },
      { tag: 'Motifs', words: ['Koi', 'Chrysanthemum', 'Anchor', 'Swallow', 'Serpent'] },
      { tag: 'Process', words: ['Flash Sheet', 'Linework', 'Shading', 'Aftercare', 'Session'] },
      { tag: 'Studio', words: ['Chair', 'Autoclave', 'Gloves', 'Workstation', 'Consent Form'] },
    ],
  },
  {
    id: 'quantum-lab',
    title: 'Quantum Lab',
    subtitle: 'A detector counting the wrong clicks',
    theme: '#67E8F9',
    seed: 2828,
    clusters: [
      { tag: 'Particles', words: ['Quark', 'Lepton', 'Boson', 'Neutrino', 'Photon'] },
      { tag: 'Concepts', words: ['Entanglement', 'Superposition', 'Decoherence', 'Tunneling', 'Spin'] },
      { tag: 'Apparatus', words: ['Accelerator', 'Cryostat', 'Detector', 'Laser Bench', 'Vacuum Chamber'] },
      { tag: 'Math', words: ['Amplitude', 'Eigenstate', 'Hamiltonian', 'Bra-Ket', 'Operator'] },
      { tag: 'People', words: ['Bohr', 'Heisenberg', 'Feynman', 'Bell', 'Dirac'] },
    ],
  },
  {
    id: 'coral-reef',
    title: 'Coral Reef',
    subtitle: 'A nursery colony under heat stress',
    theme: '#5EEAD4',
    seed: 2929,
    clusters: [
      { tag: 'Corals', words: ['Staghorn', 'Brain Coral', 'Elkhorn', 'Mushroom Coral', 'Sea Fan'] },
      { tag: 'Fish', words: ['Clownfish', 'Parrotfish', 'Wrasse', 'Grouper', 'Tang'] },
      { tag: 'Invertebrates', words: ['Cleaner Shrimp', 'Sea Urchin', 'Nudibranch', 'Giant Clam', 'Brittle Star'] },
      { tag: 'Threats', words: ['Bleaching', 'Runoff', 'Acidification', 'Overfishing', 'Crown-of-Thorns'] },
      { tag: 'Zones', words: ['Lagoon', 'Reef Crest', 'Drop-off', 'Reef Flat', 'Channel'] },
    ],
  },
  {
    id: 'steam-power',
    title: 'Steam Power',
    subtitle: 'A mill running one boiler past spec',
    theme: '#A3A3A3',
    seed: 3030,
    clusters: [
      { tag: 'Engines', words: ['Beam Engine', 'Turbine', 'Boiler', 'Piston', 'Governor'] },
      { tag: 'Fuel', words: ['Coal', 'Coke', 'Firebox', 'Stoker', 'Ash Pan'] },
      { tag: 'Railways', words: ['Locomotive', 'Tender', 'Gauge', 'Semaphore', 'Roundhouse'] },
      { tag: 'Industry', words: ['Mill', 'Foundry', 'Belt Drive', 'Flywheel', 'Rivet'] },
      { tag: 'Pressure', words: ['Steam Whistle', 'Gauge Glass', 'Valve', 'Safety Release', 'Condenser'] },
    ],
  },
  {
    id: 'cryptography',
    title: 'Cryptography',
    subtitle: 'A ciphertext with a suspiciously round nonce',
    theme: '#4ADE80',
    seed: 3131,
    clusters: [
      { tag: 'Ciphers', words: ['Vigenère', 'Enigma', 'Caesar', 'Playfair', 'One-Time Pad'] },
      { tag: 'Primitives', words: ['Hash', 'Nonce', 'Salt', 'Digest', 'Keypair'] },
      { tag: 'Protocols', words: ['Handshake', 'TLS', 'Signature', 'Key Exchange', 'Attestation'] },
      { tag: 'Attacks', words: ['Brute Force', 'Collision', 'Rainbow Table', 'Oracle', 'Side Channel'] },
      { tag: 'Folklore', words: ['Alice', 'Bob', 'Eve', 'Ciphertext', 'Plaintext'] },
    ],
  },
] as const;

export const BOARD_COUNT = PUZZLE_BANK.length;

export function boardAtIndex(index: number): PuzzleBoard {
  const safeIndex = ((index % PUZZLE_BANK.length) + PUZZLE_BANK.length) % PUZZLE_BANK.length;
  return PUZZLE_BANK[safeIndex]!;
}

export function boardById(id: string): PuzzleBoard | undefined {
  return PUZZLE_BANK.find((board) => board.id === id);
}

/** Validates the bank shape. Used by the test suite and by generation guards. */
export function auditPuzzleBank(): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const board of PUZZLE_BANK) {
    if (ids.has(board.id)) problems.push(`duplicate board id: ${board.id}`);
    ids.add(board.id);
    if (board.clusters.length !== 5) {
      problems.push(`${board.id}: expected 5 clusters, found ${board.clusters.length}`);
    }
    const tags = new Set<string>();
    for (const cluster of board.clusters) {
      if (tags.has(cluster.tag)) problems.push(`${board.id}: duplicate cluster tag ${cluster.tag}`);
      tags.add(cluster.tag);
      if (cluster.words.length !== 5) {
        problems.push(`${board.id}/${cluster.tag}: expected 5 words, found ${cluster.words.length}`);
      }
      for (const word of cluster.words) {
        if (word.trim().length === 0) problems.push(`${board.id}/${cluster.tag}: empty label`);
        if (word.length > 24) problems.push(`${board.id}: label too long: ${word}`);
      }
    }
    const words = board.clusters.flatMap((cluster) => cluster.words.map((w) => w.toLowerCase()));
    const seen = new Set<string>();
    for (const word of words) {
      if (seen.has(word)) problems.push(`${board.id}: duplicate label ${word}`);
      seen.add(word);
    }
    if (words.length !== 25) problems.push(`${board.id}: expected 25 labels, found ${words.length}`);
  }
  if (PUZZLE_BANK.length !== 30) problems.push(`expected 30 boards, found ${PUZZLE_BANK.length}`);
  return problems;
}
