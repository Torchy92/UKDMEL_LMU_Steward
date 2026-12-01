import { BADGE_BRANDS, resolveCarBrand } from './carBrand';

describe('resolveCarBrand from the game’s own make', () => {
  it.each(BADGE_BRANDS)(
    'should take %s exactly as the game spells it',
    (brand) => {
      expect(resolveCarBrand({ manufacturer: brand })).toBe(brand);
    },
  );

  it('should ignore the case and padding of the game’s make', () => {
    expect(resolveCarBrand({ manufacturer: '  aston martin ' })).toBe(
      'Aston Martin',
    );
  });

  it('should take the make from the game even when the team name says otherwise', () => {
    // A team that happens to be named after another make.
    expect(
      resolveCarBrand({
        manufacturer: 'Corvette',
        vehicleName: 'Ford Performance Racing 2026 #13:LM',
      }),
    ).toBe('Corvette');
  });

  it('should read a longer make string for the make inside it', () => {
    expect(resolveCarBrand({ manufacturer: 'Mercedes-Benz AMG' })).toBe(
      'Mercedes-AMG',
    );
    expect(resolveCarBrand({ manufacturer: 'Chevrolet Corvette' })).toBe(
      'Corvette',
    );
  });

  it('should fall through when the game’s make is one with no badge', () => {
    expect(
      resolveCarBrand({
        manufacturer: 'Some Boutique Maker',
        vehicleName: 'Toyota Racing 2026 #7:LM',
      }),
    ).toBe('Toyota');
  });
});

describe('resolveCarBrand from the vehicle name', () => {
  // Names as the game's standings give them.
  it.each([
    ['Aston Martin THOR Team 2026 #007:LM', 'Aston Martin'],
    ['Toyota Racing 2026 #7:LM', 'Toyota'],
    ['Cadillac Hertz Team Jota 2026 #12:LM', 'Cadillac'],
    ['BMW M Team WRT 2026 #15:LM', 'BMW'],
    ['Genesis Magma Racing 2026 #17:LM', 'Genesis'],
    ['Alpine Endurance Team 2026 #35:LM', 'Alpine'],
    ['Corvette Racing #33:LM', 'Corvette'],
  ])('should read the make out of "%s"', (vehicleName, expected) => {
    expect(resolveCarBrand({ vehicleName })).toBe(expected);
  });

  // The two Ferrari cars on a real grid, which the game's vehicle list does not
  // know because a custom livery is not in it. They were the reported missing
  // badge: "296" alone is not matched (see below), but "296GT3" is.
  it.each([
    ['296GT3 Custom Team 2024 #397', 'Ferrari'],
    ['296GT3 Custom Team 2026 #397', 'Ferrari'],
    ['296 GT3 Custom Team #397', 'Ferrari'],
    ['488GTE Custom Team 2023 #397', 'Ferrari'],
  ])(
    'should read a Ferrari out of the custom livery "%s"',
    (vehicleName, expected) => {
      expect(resolveCarBrand({ vehicleName })).toBe(expected);
    },
  );

  it('should not take the car number 296 for a Ferrari', () => {
    expect(
      resolveCarBrand({ vehicleName: 'Some Team #296:LM' }),
    ).toBeUndefined();
    expect(
      resolveCarBrand({ vehicleName: 'Some Team 2026 #488:LM' }),
    ).toBeUndefined();
  });

  // Every make the game's own vehicle list names, through its model folder.
  it.each([
    ['911GT3R Custom Team #397', 'Porsche'],
    ['AMGGT3Evo Custom Team #397', 'Mercedes-AMG'],
    ['RCF GT3 Custom Team #397', 'Lexus'],
    ['M4 GT3 Custom Team #397', 'BMW'],
    ['Vantage AMR Custom Team #397', 'Aston Martin'],
    ['Vanwall Vandervell 680 #5', 'Vanwall'],
    ['Peugeot TotalEnergies 9X8 #94', 'Peugeot'],
    ['G61Evo Custom Team #397', 'Ginetta'],
    ['Tipo6 Custom Team #397', 'Isotta Fraschini'],
    ['GR10 Custom Team #397', 'Toyota'],
  ])(
    'should read the make out of the game model name "%s"',
    (vehicleName, expected) => {
      expect(resolveCarBrand({ vehicleName })).toBe(expected);
    },
  );

  it.each([
    ['Mustang Custom Team 2026 #397', 'Ford'],
    ['C8RGTE Custom Team 2023 #397', 'Corvette'],
    ['Huracan Custom Team 2024 #397', 'Lamborghini'],
    ['Z06GT3R Custom Team 2025 #397', 'Corvette'],
    ['BMW GT3 Custom Team #397', 'BMW'],
    ['911GTE Custom Team 2023 #397', 'Porsche'],
  ])(
    'should read the make out of the custom livery "%s"',
    (vehicleName, expected) => {
      expect(resolveCarBrand({ vehicleName })).toBe(expected);
    },
  );

  it.each([
    'Garage 59 2026 #10:LM',
    'TF Sport 2026 #2:LM',
    'Vista AF Corse 2026 #21:LM',
    'Heart of Racing Team 2026 #23:LM',
    'Kessel Racing 2026 #57:LM',
  ])('should not guess a make for the team name "%s"', (vehicleName) => {
    expect(resolveCarBrand({ vehicleName, carClass: 'GT3' })).toBeUndefined();
  });

  it('should not mistake the car number 911 for a Porsche', () => {
    expect(
      resolveCarBrand({ vehicleName: 'Proton Competition #911:LM' }),
    ).toBeUndefined();
  });

  it('should not match a make inside a longer word', () => {
    expect(
      resolveCarBrand({ vehicleName: 'Stafford Racing #5' }),
    ).toBeUndefined();
  });

  it('should call a Chevrolet Corvette a Corvette', () => {
    expect(resolveCarBrand({ vehicleName: 'Chevrolet Corvette Z06 #4' })).toBe(
      'Corvette',
    );
  });
});

describe('resolveCarBrand from the class', () => {
  it('should call every LMP2 an Oreca', () => {
    expect(
      resolveCarBrand({
        vehicleName: 'DKR Engineering 2026 #3:LM',
        carClass: 'P2',
      }),
    ).toBe('Oreca');
  });

  it('should let a name that says otherwise win over the class', () => {
    expect(
      resolveCarBrand({ vehicleName: 'Ligier JS P2 #9', carClass: 'P2' }),
    ).toBe('Ligier');
  });

  it('should not settle the make of the other classes', () => {
    expect(resolveCarBrand({ carClass: 'GT3' })).toBeUndefined();
    expect(resolveCarBrand({ carClass: 'HY' })).toBeUndefined();
  });
});

describe('resolveCarBrand with nothing to go on', () => {
  it('should answer nothing rather than guess', () => {
    expect(resolveCarBrand({})).toBeUndefined();
    expect(
      resolveCarBrand({ manufacturer: '', vehicleName: '   ' }),
    ).toBeUndefined();
  });
});
