export function initialsFrom(firstName: string, lastName: string, email: string): string {
  const combined = `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`;
  return (combined || email.trim().slice(0, 2)).toUpperCase();
}
